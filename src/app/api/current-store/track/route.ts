import { NextResponse } from "next/server";

const API_BASE = (process.env.DATAMART_PUBLIC_API_BASE_URL ?? "https://api.datamartgh.shop/api/v1").replace(/\/$/, "");
const STORE_SLUG = process.env.DATAMART_PUBLIC_STORE_SLUG ?? "brivian-ltd";

function stageFor(status: string, tracking: string) {
  const value = `${status} ${tracking}`.toLowerCase();
  if (/(deliver|complete|success|fulfilled)/.test(value)) return "completed";
  if (/(refund|cancel|fail|reject)/.test(value)) return value.includes("refund") ? "refunded" : "manual_review";
  if (/(process|dispatch|deliver|transit)/.test(value)) return "supplier_processing";
  if (/(paid|confirm|verified)/.test(value)) return "payment_verified";
  if (/(pending|await)/.test(value)) return "awaiting_payment";
  return "created";
}

function amountMinor(order: Record<string, unknown>) {
  const product = (order.product ?? {}) as Record<string, unknown>;
  const amount = Number(order.amount ?? order.totalAmount ?? order.sellingPrice ?? product.sellingPrice ?? product.price ?? 0);
  return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
}

function mapOrder(order: Record<string, unknown>) {
  const product = (order.product ?? {}) as Record<string, unknown>;
  const upstreamNetwork = String(product.network ?? order.network ?? "").toUpperCase();
  const network = upstreamNetwork === "YELLO" ? "MTN" : upstreamNetwork === "AT_PREMIUM" ? "AIRTELTIGO" : upstreamNetwork;
  const capacityGb = Number(product.capacity ?? product.capacityGb ?? order.capacity ?? 0);
  const reference = String(order.orderReference ?? order.reference ?? order.transactionId ?? "");
  const status = String(order.status ?? order.paymentStatus ?? "pending");
  const tracking = String(order.tracking ?? order.deliveryStatus ?? "");
  const createdAt = String(order.createdAt ?? order.created_at ?? order.date ?? new Date().toISOString());
  const updatedAt = String(order.updatedAt ?? order.updated_at ?? order.lastUpdated ?? createdAt);
  return {
    reference,
    sku: `${network}-${capacityGb}GB`,
    network,
    capacityGb: Number.isFinite(capacityGb) ? capacityGb : 0,
    amountMinor: amountMinor(order),
    recipient: String(order.phoneNumber ?? order.recipient ?? order.recipientPhone ?? "Not provided"),
    paymentStatus: /refund/i.test(status) ? "refunded" : /paid|success|complete|delivered/i.test(status) ? "paid" : "awaiting_payment",
    supplierStatus: status,
    stage: stageFor(status, tracking),
    supplierName: "DataGHmart",
    createdAt,
    updatedAt,
    trackingSource: "current_store" as const,
  };
}

export async function POST(request: Request) {
  try {
    const input = (await request.json()) as { query?: string };
    const query = String(input.query ?? "").trim();
    if (!query) return NextResponse.json({ error: "Enter an order reference, transaction ID or phone number." }, { status: 400 });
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
    if (!response.ok || orders.length === 0) return NextResponse.json({ error: body.message ?? body.error ?? "No matching order was found." }, { status: 404 });
    return NextResponse.json(mapOrder(orders[0]));
  } catch {
    return NextResponse.json({ error: "Live tracking is temporarily unavailable. Please try again shortly." }, { status: 502 });
  }
}
