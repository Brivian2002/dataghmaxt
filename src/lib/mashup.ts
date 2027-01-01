import { db } from "@/lib/db";
import { developerMashupPurchase, localPhone } from "@/lib/datamart";
import { PAYMENT_STATUS } from "@/lib/state";
import { writeAudit } from "@/lib/audit";
import { isNetworkForcedOutOfStock } from "@/lib/network-availability-state";
import { fetchMashupPackages } from "@/lib/current-store";

/**
 * MTN MashUp orders - the documented purchase path.
 *
 * The public agent-store purchase/initialize endpoint only accepts real
 * product ObjectIds and the MashUp feed exposes no product id, so MashUp
 * checkout uses the platform's own Paystack merchant account (hosted) and
 * dispatches through the DataMart Developer API POST /mashup/purchase
 * ("send the package you want, not a price" - comboCost identifies the
 * package; the chargeable amount is recomputed server-side by DataMart).
 *
 * No simulated states: a stage only advances on a real gateway/upstream
 * response. When the developer API key is missing the order stays
 * dispatch_pending and surfaces honestly as "dispatch queued".
 */

const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Public MashUp order reference, e.g. DGH-M-7KQ2X1. */
export function newMashupReference(): string {
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += REF_ALPHABET[b % REF_ALPHABET.length];
  return `DGH-M-${s}`;
}

/** Customer-facing 4-stage tracking (Part 1 requirement 3). */
export type MashupStage =
  | "awaiting_payment"
  | "payment_confirmed"
  | "order_processing"
  | "sending_data"
  | "delivered"
  | "failed"
  | "refunded";

export function mashupStage(paymentStatus: string, upstreamStatus: string): MashupStage {
  if (paymentStatus === "refunded") return "refunded";
  if (paymentStatus === "refund_pending") return "refunded";
  if (upstreamStatus === "failed" || upstreamStatus === "manual_review") return "failed";
  if (upstreamStatus === "completed") return "delivered";
  if (paymentStatus !== PAYMENT_STATUS.PAYMENT_VERIFIED) return "awaiting_payment";
  if (upstreamStatus === "none" || upstreamStatus === "dispatch_pending") return "payment_confirmed";
  if (upstreamStatus === "upstream_processing") return "sending_data";
  return "order_processing";
}

export function mashupProgress(stage: MashupStage): { step: number; total: number; label: string } {
  const steps: Array<Exclude<MashupStage, "awaiting_payment" | "failed" | "refunded">> = [
    "payment_confirmed",
    "order_processing",
    "sending_data",
    "delivered",
  ];
  const labels: Record<string, string> = {
    payment_confirmed: "Payment Confirmed",
    order_processing: "Order Processing",
    sending_data: "Sending Data",
    delivered: "Successfully Delivered",
    awaiting_payment: "Awaiting payment",
    failed: "Needs attention",
    refunded: "Refunded",
  };
  const idx = steps.indexOf(stage as never);
  return { step: idx >= 0 ? idx : 0, total: steps.length - 1, label: labels[stage] ?? stage };
}

/**
 * Idempotent server-side confirmation of a MashUp payment.
 * Amount mismatch goes to payment_pending + audit, never silently accepted.
 */
export async function confirmMashupPayment(
  publicReference: string,
  verified: { amountMinor: number | null; currency: string | null; source: string }
): Promise<{ accepted: boolean; mismatch: boolean; detail: string }> {
  const order = await db.mashupOrder.findUnique({ where: { publicReference } });
  if (!order) return { accepted: false, mismatch: false, detail: "MashUp order not found" };
  if (order.paymentStatus === PAYMENT_STATUS.PAYMENT_VERIFIED) {
    return { accepted: true, mismatch: false, detail: "already verified" };
  }

  const mismatch =
    verified.amountMinor === null || verified.amountMinor !== order.sellingPriceMinor ||
    verified.currency === null || verified.currency.toUpperCase() !== order.currency.toUpperCase();
  if (mismatch) {
    await writeAudit({
      action: "mashup.payment.mismatch",
      entityType: "mashup_order",
      entityId: order.id,
      newValue: { expected: order.sellingPriceMinor, received: verified.amountMinor, expectedCurrency: order.currency, receivedCurrency: verified.currency, source: verified.source },
    });
    return { accepted: false, mismatch: true, detail: "amount mismatch" };
  }

  const updated = await db.mashupOrder.updateMany({
    where: { id: order.id, paymentStatus: { not: PAYMENT_STATUS.PAYMENT_VERIFIED } },
    data: { paymentStatus: PAYMENT_STATUS.PAYMENT_VERIFIED },
  });
  if (updated.count === 0) return { accepted: true, mismatch: false, detail: "already verified" };

  await writeAudit({
    action: "mashup.payment.verified",
    entityType: "mashup_order",
    entityId: order.id,
    newValue: { reference: publicReference, amountMinor: order.sellingPriceMinor, source: verified.source },
  });
  await dispatchMashupOrder(order.id);
  return { accepted: true, mismatch: false, detail: "payment confirmed; dispatch queued" };
}

/** Webhook entry: amount comes from the signed Paystack event payload. */
export async function confirmMashupPaymentFromWebhook(
  reference: string,
  data: Record<string, unknown>
): Promise<{ accepted: boolean; detail: string }> {
  const result = await confirmMashupPayment(reference, {
    amountMinor: typeof data.amount === "number" ? data.amount : null,
    currency: typeof data.currency === "string" ? data.currency : null,
    source: "paystack_webhook",
  });
  return { accepted: result.accepted, detail: result.detail };
}

/**
 * Credit the storefront's reseller (and their parent override) once the combo
 * is delivered. Idempotent via the profit engine's reference check.
 */
async function creditMashupCompletion(orderId: string): Promise<void> {
  const order = await db.mashupOrder.findUnique({ where: { id: orderId } });
  if (!order?.resellerId) return;
  const { creditResellerForSale } = await import("@/lib/profit");
  await creditResellerForSale({
    resellerId: order.resellerId,
    reference: order.publicReference,
    sellingPriceMinor: order.sellingPriceMinor,
    basePriceMinor: order.basePriceMinor,
    orderId: null,
  });
}

/**
 * Dispatch a paid MashUp order through the documented developer API.
 * An atomic conditional write places a short-lived claim in upstreamNote.
 * That serializes simultaneous callbacks/reconcile runs while allowing a
 * stale dispatch_pending order to be retried after a crashed worker.
 */
export async function dispatchMashupOrder(orderId: string): Promise<{ dispatched: boolean; detail: string }> {
  const order = await db.mashupOrder.findUnique({ where: { id: orderId } });
  if (!order) return { dispatched: false, detail: "order not found" };
  if (order.paymentStatus !== PAYMENT_STATUS.PAYMENT_VERIFIED) {
    return { dispatched: false, detail: `payment not verified (${order.paymentStatus})` };
  }
  // The switch cannot cancel a hosted payment, but it can stop our own DataMart
  // Developer API dispatch when an older checkout is paid after MashUp is disabled.
  if (await isNetworkForcedOutOfStock("MASHUP")) {
    const detail = "The global MashUp switch is ON; delivery is held for manual review";
    await db.mashupOrder.update({ where: { id: order.id }, data: { upstreamStatus: "manual_review", upstreamNote: detail } });
    await writeAudit({
      action: "mashup.dispatch.network_switch_hold",
      entityType: "mashup_order",
      entityId: order.id,
      newValue: { network: "MASHUP", reason: detail },
    });
    return { dispatched: false, detail };
  }
  if (order.upstreamStatus === "completed") return { dispatched: true, detail: "already delivered" };

  const now = Date.now();
  const existingClaim = order.upstreamNote?.match(/^dispatching:(\d+):/);
  if (existingClaim && now - Number(existingClaim[1]) < 10 * 60 * 1000) {
    return { dispatched: true, detail: "dispatch already in progress" };
  }
  if (order.upstreamStatus !== "none" && order.upstreamStatus !== "dispatch_pending") {
    return { dispatched: false, detail: `order is not dispatchable (${order.upstreamStatus})` };
  }

  const currentOffers = await fetchMashupPackages({ resellerId: order.resellerId });
  const exactOfferAvailable = currentOffers.some((offer) => offer.dataMb === order.dataMb && Number(offer.comboCost) === order.comboCost);
  if (!exactOfferAvailable) {
    const detail = "The selected MashUp package is no longer confirmed available; delivery is held for manual review";
    await db.mashupOrder.update({ where: { id: order.id }, data: { upstreamStatus: "manual_review", upstreamNote: detail } });
    await writeAudit({
      action: "mashup.dispatch.bundle_stock_hold",
      entityType: "mashup_order",
      entityId: order.id,
      newValue: { dataMb: order.dataMb, comboCost: order.comboCost, reason: detail },
    });
    return { dispatched: false, detail };
  }

  const claimNote = `dispatching:${now}:${globalThis.crypto.randomUUID()}`;

  const claimed = await db.mashupOrder.updateMany({
    where: { id: order.id, paymentStatus: PAYMENT_STATUS.PAYMENT_VERIFIED, upstreamStatus: { in: ["none", "dispatch_pending"] }, upstreamNote: order.upstreamNote },
    data: { upstreamStatus: "dispatch_pending", upstreamNote: claimNote },
  });
  if (claimed.count === 0) return { dispatched: true, detail: "dispatch already in progress" };

  const result = await developerMashupPurchase({
    phoneNumber: localPhone(order.recipient),
    comboCost: order.comboCost,
    ref: order.publicReference,
  });

  if (result.ok && result.data) {
    const upstream = result.data as { orderId?: string; reference?: string; orderStatus?: string };
    const upstreamRef = upstream.orderId ?? upstream.reference ?? order.publicReference;
    await db.mashupOrder.update({
      where: { id: order.id },
      data: {
        upstreamStatus: upstream.orderStatus === "completed" ? "completed" : "upstream_processing",
        upstreamRef,
      upstreamNote: result.message ?? null,
      },
    });
    if (upstream.orderStatus === "completed") await creditMashupCompletion(order.id);
    await writeAudit({
      action: "mashup.dispatch.accepted",
      entityType: "mashup_order",
      entityId: order.id,
      newValue: { upstreamRef, orderStatus: upstream.orderStatus ?? null },
    });
    return { dispatched: true, detail: "accepted by DataMart" };
  }

  // Honest failure handling: ambiguous outcomes stay queued for retry, hard
  // rejections go to manual review with the real upstream message preserved.
  const retryable = result.code === "dev_api_not_configured" || result.code === "network_error" || result.httpStatus === null || (result.httpStatus ?? 500) >= 500 || result.httpStatus === 429;
  await db.mashupOrder.update({
    where: { id: order.id },
    data: {
      upstreamStatus: retryable ? "dispatch_pending" : "manual_review",
      upstreamNote: result.message ?? result.code ?? "dispatch failed",
    },
  });
  await writeAudit({
    action: "mashup.dispatch.failed",
    entityType: "mashup_order",
    entityId: order.id,
    newValue: { code: result.code, httpStatus: result.httpStatus, message: result.message },
  });
  return { dispatched: false, detail: result.message ?? result.code ?? "dispatch failed" };
}

/**
 * Push an upstream MashUp order forward from its authoritative status
 * (used by tracking reads so the UI never invents a state).
 */
export async function refreshMashupFromUpstream(publicReference: string): Promise<void> {
  const order = await db.mashupOrder.findUnique({ where: { publicReference } });
  if (!order || !order.upstreamRef || order.upstreamStatus === "completed" || order.upstreamStatus === "failed" || order.upstreamStatus === "manual_review") return;
  const { developerOrderStatus } = await import("@/lib/datamart");
  const status = await developerOrderStatus(order.upstreamRef);
  if (!status.ok || !status.data) return;
  const upstream = String(status.data.orderStatus ?? "").toLowerCase();
  if (!upstream) return;
  const mapped =
    upstream === "completed" ? "completed"
    : upstream === "failed" || upstream === "cancelled" ? "manual_review"
    : upstream === "refunded" ? "manual_review"
    : "upstream_processing";
  await db.mashupOrder.update({ where: { id: order.id }, data: { upstreamStatus: mapped, upstreamNote: `upstream: ${upstream}` } });
  if (mapped === "completed") await creditMashupCompletion(order.id);
}
