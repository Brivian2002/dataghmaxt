import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { maskPhone, normalizeGhanaPhone } from "@/lib/phone";
import { orderStage, stageProgress, fourStageTracker, type FourStageTrackerView } from "@/lib/state";
import { confirmMashupPayment, mashupStage, mashupProgress, refreshMashupFromUpstream } from "@/lib/mashup";
import { getPaymentAdapter } from "@/lib/payments";

const API_BASE = (process.env.DATAMART_PUBLIC_API_BASE_URL ?? "https://api.datamartgh.shop/api/v1").replace(/\/$/, "");
const STORE_SLUG = process.env.DATAMART_PUBLIC_STORE_SLUG ?? "brivian-ltd";

function safeProviderEta(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

function amountMinor(order: Record<string, unknown>) {
  const product = (order.product ?? {}) as Record<string, unknown>;
  const amount = Number(order.amount ?? order.totalAmount ?? order.sellingPrice ?? product.sellingPrice ?? product.price ?? 0);
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
}

/** DataGHmart platform order (created by our own checkout + payment webhooks). */
function mapPlatformOrder(order: {
  publicReference: string;
  sku: string;
  network: string;
  capacityGb: number;
  sellingPriceMinor: number;
  currency: string;
  recipient: string;
  paymentStatus: string;
  supplierStatus: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  const stage = orderStage(order.paymentStatus, order.supplierStatus);
  const four: FourStageTrackerView = fourStageTracker(order.paymentStatus, order.supplierStatus);
  return {
    reference: order.publicReference,
    sku: order.sku,
    network: order.network,
    capacityGb: order.capacityGb,
    amountMinor: order.sellingPriceMinor,
    currency: order.currency,
    recipient: maskedRecipient(order.recipient),
    paymentStatus: order.paymentStatus,
    supplierStatus: order.supplierStatus,
    stage,
    progress: stageProgress(stage),
    fourStage: { current: four.step, stages: four.stages, terminal: four.terminal, awaitingPayment: four.awaitingPayment },
    supplierName: "DataGHmart",
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    estimatedArrivalAt: null,
    trackingSource: "dataghmart" as const,
  };
}

/** Platform MTN MashUp order - same 4-stage tracker, mashup-specific fields. */
function mapMashupOrder(order: {
  publicReference: string;
  dataMb: number;
  onnetMinutes: number;
  offnetMinutes: number;
  sms: number;
  validityDays: number;
  sellingPriceMinor: number;
  currency: string;
  recipient: string;
  recipientName: string | null;
  paymentStatus: string;
  upstreamStatus: string;
  upstreamNote: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  const stage = mashupStage(order.paymentStatus, order.upstreamStatus);
  const progress = mashupProgress(stage);
  const dispatch =
    order.upstreamStatus === "completed"
      ? "completed"
      : order.upstreamStatus === "upstream_processing"
        ? "supplier_processing"
        : order.upstreamStatus === "manual_review" || order.upstreamStatus === "failed"
          ? "manual_review"
          : "dispatch_pending";
  const four: FourStageTrackerView = fourStageTracker(order.paymentStatus, dispatch);
  return {
    reference: order.publicReference,
    sku: `MTN-MASHUP-${order.dataMb}MB`,
    network: "MTN",
    capacityGb: Number((order.dataMb / 1024).toFixed(2)),
    amountMinor: order.sellingPriceMinor,
    currency: order.currency,
    recipient: maskedRecipient(order.recipient),
    paymentStatus: order.paymentStatus,
    supplierStatus: order.upstreamStatus,
    stage,
    progress,
    fourStage: { current: four.step, stages: four.stages, terminal: four.terminal, awaitingPayment: four.awaitingPayment },
    supplierName: "DataGHmart",
    bundleSummary: `${order.dataMb >= 1024 ? `${(order.dataMb / 1024).toFixed(2)} GB` : `${order.dataMb} MB`} data · ${order.onnetMinutes} MTN mins · ${order.offnetMinutes} other-network mins · ${order.sms} SMS · ${order.validityDays} days`,
    upstreamNote: order.upstreamNote?.startsWith("dispatching:") ? null : order.upstreamNote,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    trackingSource: "mashup" as const,
  };
}

function maskedRecipient(recipient: string) {
  const normalized = normalizeGhanaPhone(recipient);
  return normalized ? maskPhone(normalized) : recipient;
}

function mapStoreOrder(order: Record<string, unknown>) {
  const product = (order.product ?? {}) as Record<string, unknown>;
  const upstreamNetwork = String(product.network ?? order.network ?? "").toUpperCase();
  const network = upstreamNetwork === "YELLO" ? "MTN" : upstreamNetwork === "AT_PREMIUM" ? "AIRTELTIGO" : upstreamNetwork;
  const capacityGb = Number(product.capacity ?? product.capacityGb ?? order.capacity ?? 0);
  const reference = String(order.orderReference ?? order.reference ?? order.transactionId ?? "");
  const status = String(order.status ?? "pending");
  const tracking = String(order.tracking ?? order.deliveryStatus ?? "");
  const paymentEvidence = String(order.paymentStatus ?? order.payment_status ?? order.paymentState ?? order.payment_state ?? "");
  const createdAt = String(order.createdAt ?? order.created_at ?? order.date ?? new Date().toISOString());
  const updatedAt = String(order.updatedAt ?? order.updated_at ?? order.lastUpdated ?? createdAt);
  const providerEta = order.estimatedDeliveryAt ?? order.estimated_delivery_at ?? order.eta ?? order.deliveryEta;
  const estimatedArrivalAt = safeProviderEta(providerEta);
  const statusValue = status.toLowerCase().trim();
  const paymentValue = paymentEvidence.toLowerCase().trim();
  const providerValue = `${statusValue} ${paymentValue}`;
  const mappedStatus = /refund|chargeback/.test(providerValue)
    ? "refunded"
    : /fail|declin|reject|abandon/.test(providerValue)
      ? "payment_failed"
      : /^(paid|success|successful|verified|payment_verified)$/.test(statusValue) || /^(paid|success|successful|verified|payment_verified)$/.test(paymentValue)
        ? "payment_verified"
        : "awaiting_payment";
  const dispatchValue = `${statusValue} ${tracking.toLowerCase()}`;
  const mappedDispatch = /deliver|complete|fulfilled/.test(dispatchValue)
    ? "completed"
    : /refund|cancel/.test(dispatchValue)
      ? "cancelled"
      : /fail|reject/.test(dispatchValue)
        ? "supplier_failed"
        : /process|dispatch|transit/.test(dispatchValue)
          ? "supplier_processing"
          : "none";
  const four: FourStageTrackerView = fourStageTracker(mappedStatus, mappedDispatch);
  return {
    reference,
    sku: `${network}-${capacityGb}GB`,
    network,
    capacityGb: Number.isFinite(capacityGb) ? capacityGb : 0,
    amountMinor: amountMinor(order),
    recipient: String(order.phoneNumber ?? order.recipient ?? order.recipientPhone ?? "Not provided"),
    paymentStatus: mappedStatus,
    supplierStatus: mappedDispatch,
    stage: orderStage(mappedStatus, mappedDispatch),
    progress: stageProgress(orderStage(mappedStatus, mappedDispatch)),
    fourStage: { current: four.step, stages: four.stages, terminal: four.terminal, awaitingPayment: four.awaitingPayment },
    supplierName: "DataGHmart",
    createdAt,
    updatedAt,
    estimatedArrivalAt,
    trackingSource: "current_store" as const,
  };
}

/**
 * Server-side verification of a pending MashUp payment. The tracking page
 * triggers this so a customer returning from Paystack sees the real gateway
 * status even before the webhook arrives. Idempotent + rate-limited by
 * updatedAt (>= 12s since last update) to avoid hammering the gateway.
 */
async function maybeVerifyPendingMashup(reference: string): Promise<void> {
  const order = await db.mashupOrder.findUnique({ where: { publicReference: reference } });
  if (!order || order.paymentStatus !== "awaiting_payment") return;
  if (Date.now() - order.updatedAt.getTime() < 12_000) return;
  try {
    const verified = await getPaymentAdapter("paystack").verify(reference);
    if (verified.status === "payment_verified" && verified.reference === reference) {
      await confirmMashupPayment(reference, {
        amountMinor: verified.amountMinor,
        currency: verified.currency,
        source: "track_page_verify",
      });
    } else if (verified.status === "payment_failed" && verified.reference === reference) {
      await db.mashupOrder.updateMany({ where: { id: order.id, paymentStatus: { not: "payment_verified" } }, data: { paymentStatus: "payment_failed" } });
    }
  } catch {
    // Gateway unreachable - the webhook path or the next refresh will confirm.
  }
}

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as { query?: string };
    const query = String(input.query ?? "").trim();
    if (!query) return NextResponse.json({ error: "Enter an order reference, transaction ID or phone number." }, { status: 400 });

    // 1) DataGHmart platform orders (primary): order references from our own
    //    checkout (DGH-...) or the recipient's phone number. These are real
    //    rows in our database - no external dependency.
    const normalizedPhone = normalizeGhanaPhone(query);
    const localPhone = normalizedPhone ? `0${normalizedPhone.slice(4)}` : null;
    const orFilters: Array<{ publicReference: string } | { recipient: string }> = [
      { publicReference: query.toUpperCase() },
    ];
    if (normalizedPhone) orFilters.push({ recipient: normalizedPhone });
    if (localPhone) orFilters.push({ recipient: localPhone });
    orFilters.push({ recipient: query });

    const platformOrder = await db.internalOrder.findFirst({
      where: { OR: orFilters },
      orderBy: { createdAt: "desc" },
    });
    if (platformOrder) {
      return NextResponse.json({ ...mapPlatformOrder(platformOrder), autoRefresh: true });
    }

    // 2) MTN MashUp orders (DGH-M-... or recipient phone). A pending payment
    //    is verified server-side with the real Paystack API before mapping.
    const mashupOrder = await db.mashupOrder.findFirst({
      where: { OR: orFilters },
      orderBy: { createdAt: "desc" },
    });
    if (mashupOrder) {
      if (mashupOrder.paymentStatus === "awaiting_payment") await maybeVerifyPendingMashup(mashupOrder.publicReference);
      if (mashupOrder.upstreamRef) await refreshMashupFromUpstream(mashupOrder.publicReference);
      const fresh = await db.mashupOrder.findUnique({ where: { id: mashupOrder.id } });
      if (fresh) return NextResponse.json({ ...mapMashupOrder(fresh), autoRefresh: true });
    }

    // 3) Orders placed on the underlying customer store - live lookup.
    const searchField = /^\+?\d{9,15}$/.test(query.replace(/[\s-]/g, "")) ? "phoneNumber" : /^(TXN|TRX|PAY|DGH)/i.test(query) ? "reference" : "transactionId";
    const payload = { storeSlug: STORE_SLUG, [searchField]: query, page: 1, limit: 20 };
    const response = await fetch(`${API_BASE}/momo-purchase/track`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": "DataGHmart/1.0 (+https://dataghmart.vercel.app)" },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const body = (await response.json().catch(() => ({}))) as { data?: { orders?: Array<Record<string, unknown>> }; message?: string; error?: string };
    const orders = Array.isArray(body.data?.orders) ? body.data.orders : [];
    if (!response.ok || orders.length === 0) {
      return NextResponse.json(
        { error: response.ok ? "No matching order was found." : `No matching DataGHmart order was found.${body.message && body.message !== "Route not found" ? ` (${body.message})` : ""}` },
        { status: 404 },
      );
    }
    return NextResponse.json({ ...mapStoreOrder(orders[0]), autoRefresh: true });
  } catch {
    return NextResponse.json({ error: "Live tracking is temporarily unavailable. Please try again shortly." }, { status: 502 });
  }
}
