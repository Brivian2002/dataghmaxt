/**
 * Webhook signature verification and durable event processing (section 10).
 * - DataMart stores: HMAC-SHA256 over the raw JSON body, X-Webhook-Signature header.
 * - Paystack: HMAC-SHA512 over the raw body, x-paystack-signature header.
 *
 * Events are persisted BEFORE processing and deduplicated by (provider, eventId);
 * delivery is acknowledged with HTTP 2xx promptly.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";
import { secretByRef } from "@/lib/env";
import { confirmBulkPaymentSuccess, confirmPaymentSuccess, getPaymentAdapter, markPaymentFailed } from "@/lib/payments";
import { ATTEMPT_STATUS, PAYMENT_STATUS, SUPPLIER_STATUS } from "@/lib/state";
import { writeAudit } from "@/lib/audit";

export function verifyHmac(
  rawBody: string,
  signature: string | null,
  secret: string,
  algo: "sha256" | "sha512"
): boolean {
  if (!signature || !secret) return false;
  const expected = createHmac(algo, secret).update(rawBody, "utf8").digest("hex");
  const a = Buffer.from(signature.trim().toLowerCase());
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function redactPayload(payload: Record<string, unknown>): string {
  const clone: Record<string, unknown> = { ...payload };
  for (const k of Object.keys(clone)) {
    if (/card|cvv|pan|authorization/i.test(k)) clone[k] = "[redacted]";
  }
  return JSON.stringify(clone).slice(0, 6000);
}

interface StoredEvent {
  duplicate: boolean;
  id: string;
  status: string;
}

/** Persist the event first (unique per provider+eventId) - returns duplicate flag. */
async function storeEvent(input: {
  provider: string;
  supplierId?: string | null;
  eventId: string;
  eventType?: string | null;
  signatureValid: boolean;
  payload: Record<string, unknown>;
}): Promise<StoredEvent> {
  try {
    const created = await db.webhookEvent.create({
      data: {
        provider: input.provider,
        supplierId: input.supplierId ?? null,
        eventId: input.eventId,
        eventType: input.eventType ?? null,
        signatureValid: input.signatureValid,
        payloadRedacted: redactPayload(input.payload),
      },
    });
    return { duplicate: false, id: created.id, status: created.status };
  } catch (error) {
    const existing = await db.webhookEvent.findUnique({
      where: { provider_eventId: { provider: input.provider, eventId: input.eventId } },
    });
    // Only a confirmed unique-key collision is a duplicate. A transient DB
    // failure with no stored event must propagate so the provider can retry.
    if (existing && (error as { code?: string })?.code === "P2002") {
      return { duplicate: existing.status === "processed", id: existing.id, status: existing.status };
    }
    throw error;
  }
}

// ---------------------------------------------------------------- supplier webhooks

export interface SupplierWebhookInput {
  store: "simple" | "full";
  rawBody: string;
  signature: string | null;
}

/** DataMart supplier webhook (order.completed, order.failed, order.refunded...). */
export async function processSupplierWebhook(input: SupplierWebhookInput): Promise<{ accepted: boolean; detail: string }> {
  const internalCode = input.store === "simple" ? "datamart_simple" : "datamart_full";
  const supplier = await db.supplier.findUnique({ where: { internalCode } });
  if (!supplier) return { accepted: false, detail: "Unknown supplier" };

  const secret = secretByRef(supplier.webhookSecretRef);
  const valid = verifyHmac(input.rawBody, input.signature, secret, "sha256");
  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(input.rawBody) as Record<string, unknown>;
  } catch {
    payload = {};
  }

  const eventType = String(payload.event ?? payload.type ?? "unknown");
  const data = (payload.data ?? payload) as Record<string, unknown>;
  const eventId = String(payload.id ?? payload.event_id ?? `${eventType}:${data.reference ?? data.orderReference ?? data.order_reference ?? Date.now()}`);
  // The documented DataMart payload carries orderReference (camelCase);
  // snake_case and plain reference are accepted for compatibility.
  const supplierReference = (data.reference ?? data.orderReference ?? data.order_reference ?? null) as string | null;

  // Never persist an untrusted event under its provider event ID: otherwise a
  // forged payload could reserve the ID before the authentic notification.
  if (!valid) return { accepted: false, detail: "invalid signature" };

  const stored = await storeEvent({
    provider: internalCode,
    supplierId: supplier.id,
    eventId,
    eventType,
    signatureValid: valid,
    payload,
  });
  if (stored.duplicate) return { accepted: true, detail: "duplicate event acknowledged" };

  try {
    if (eventType === "order.completed" && supplierReference) {
      const attempt = await db.supplierOrderAttempt.findFirst({
        where: { supplierReference, supplierId: supplier.id },
        orderBy: { submittedAt: "desc" },
      });
      if (attempt) {
        await db.supplierOrderAttempt.update({
          where: { id: attempt.id },
          data: { status: ATTEMPT_STATUS.RECONCILED, resolutionStatus: SUPPLIER_STATUS.COMPLETED, resolvedAt: new Date() },
        });
        const { markOrderCompleted } = await import("@/lib/routing");
        await markOrderCompleted(attempt.internalOrderId, supplier.id, attempt.costMinor ?? 0, supplierReference);
      }
    } else if (eventType === "order.failed" && supplierReference) {
      const attempt = await db.supplierOrderAttempt.findFirst({
        where: { supplierReference, supplierId: supplier.id },
        orderBy: { submittedAt: "desc" },
      });
      if (attempt) {
        await db.supplierOrderAttempt.update({
          where: { id: attempt.id },
          data: { status: ATTEMPT_STATUS.FAILED, resolutionStatus: SUPPLIER_STATUS.SUPPLIER_FAILED, resolvedAt: new Date() },
        });
        await db.internalOrder.update({ where: { id: attempt.internalOrderId }, data: { supplierStatus: SUPPLIER_STATUS.MANUAL_REVIEW } });
        await writeAudit({ action: "supplier.webhook_failed", entityType: "internal_order", entityId: attempt.internalOrderId, newValue: { supplierReference, code: data.code ?? null } });
      }
    }

    await db.webhookEvent.update({ where: { id: stored.id }, data: { status: "processed", processedAt: new Date() } });
    return { accepted: true, detail: `processed ${eventType}` };
  } catch (e) {
    await db.webhookEvent.update({ where: { id: stored.id }, data: { status: "failed", processedAt: new Date() } });
    return { accepted: false, detail: e instanceof Error ? e.message : "processing error" };
  }
}

// ---------------------------------------------------------------- payment webhooks

export interface PaymentWebhookInput {
  provider: "paystack";
  rawBody: string;
  signature: string | null;
}

/** Paystack webhook; verifies signature, dedupes, confirms payment server-side. */
export async function processPaymentWebhook(input: PaymentWebhookInput): Promise<{ accepted: boolean; detail: string }> {
  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(input.rawBody) as Record<string, unknown>;
  } catch {
    return { accepted: false, detail: "invalid json" };
  }

  const valid = verifyHmac(input.rawBody, input.signature, process.env.PAYSTACK_WEBHOOK_SECRET ?? "", "sha512");

  const eventType = String(payload.event ?? "unknown");
  const data = (payload.data ?? {}) as Record<string, unknown>;
  const reference = String(data.reference ?? "");
  const eventId = String(payload.id ?? `${eventType}:${reference}:${data.amount ?? ""}`);

  // Do not let an invalid signature reserve the authentic event's unique key.
  if (!valid) return { accepted: false, detail: "invalid signature" };

  const stored = await storeEvent({
    provider: input.provider,
    eventId,
    eventType,
    signatureValid: valid,
    payload,
  });
  if (stored.duplicate) return { accepted: true, detail: "duplicate event acknowledged" };

  const intent = await db.paymentIntent.findUnique({ where: { providerReference: reference } });
  if (!intent) {
    const bulk = await db.bulkCheckout.findUnique({ where: { providerReference: reference } });
    if (bulk) {
      if (eventType === "charge.failed") {
        await db.$transaction(async (tx) => {
          const failed = await tx.bulkCheckout.updateMany({ where: { id: bulk.id, paymentStatus: { in: ["created", PAYMENT_STATUS.PAYMENT_PENDING] } }, data: { paymentStatus: PAYMENT_STATUS.PAYMENT_FAILED } });
          if (!failed.count) return;
          const items = await tx.bulkCheckoutItem.findMany({ where: { bulkCheckoutId: bulk.id }, select: { internalOrderId: true } });
          const orderIds = items.map((item) => item.internalOrderId);
          if (orderIds.length) await tx.internalOrder.updateMany({ where: { id: { in: orderIds }, paymentStatus: { in: ["created", PAYMENT_STATUS.AWAITING_PAYMENT, PAYMENT_STATUS.PAYMENT_PENDING] } }, data: { paymentStatus: PAYMENT_STATUS.PAYMENT_FAILED } });
        });
      } else if (eventType === "charge.success" || eventType === "payment.succeeded") {
        const verified = await getPaymentAdapter("paystack").verify(reference).catch(() => null);
        if (!verified || verified.status !== "payment_verified" || verified.reference !== reference) {
          await db.webhookEvent.update({ where: { id: stored.id }, data: { status: "failed", processedAt: new Date() } });
          return { accepted: false, detail: "Paystack verification did not confirm bulk success" };
        }
        const result = await confirmBulkPaymentSuccess(reference, { amountMinor: verified.amountMinor, currency: verified.currency, gatewayFeeMinor: verified.feeMinor });
        if (result.mismatch) {
          await db.webhookEvent.update({ where: { id: stored.id }, data: { status: "failed", processedAt: new Date() } });
          return { accepted: false, detail: "bulk payment amount or currency mismatch" };
        }
      }
      await db.webhookEvent.update({ where: { id: stored.id }, data: { status: "processed", processedAt: new Date() } });
      return { accepted: true, detail: `processed bulk ${eventType}` };
    }
    // MashUp orders use the platform's own Paystack account with a DGH-M-
    // prefixed reference and no PaymentIntent row - confirm and dispatch.
    if (reference.startsWith("DGH-M")) {
      if (eventType !== "charge.success" && eventType !== "payment.succeeded") {
        if (eventType === "charge.failed") {
          await db.mashupOrder.updateMany({
            where: { publicReference: reference, paymentStatus: { not: "payment_verified" } },
            data: { paymentStatus: "payment_failed" },
          });
        }
        await db.webhookEvent.update({ where: { id: stored.id }, data: { status: "processed", processedAt: new Date() } });
        return { accepted: true, detail: `recorded ${eventType}; not a successful-payment trigger` };
      }
      const verified = await getPaymentAdapter("paystack").verify(reference).catch(() => null);
      if (!verified || verified.status !== "payment_verified" || verified.reference !== reference) {
        await db.webhookEvent.update({ where: { id: stored.id }, data: { status: "failed", processedAt: new Date() } });
        return { accepted: false, detail: "Paystack verification did not confirm success" };
      }
      const { confirmMashupPaymentFromWebhook } = await import("@/lib/mashup");
      const mashupResult = await confirmMashupPaymentFromWebhook(reference, {
        amount: verified.amountMinor,
        currency: verified.currency,
      });
      await db.webhookEvent.update({
        where: { id: stored.id },
        data: { status: mashupResult.accepted ? "processed" : "failed", processedAt: new Date() },
      });
      return { accepted: mashupResult.accepted, detail: mashupResult.detail };
    }
    await db.webhookEvent.update({ where: { id: stored.id }, data: { status: "failed", processedAt: new Date() } });
    return { accepted: false, detail: "unknown payment reference" };
  }

  await db.paymentEvent.create({
    data: {
      paymentIntentId: intent.id,
      providerEventId: eventId,
      signatureValid: true,
      eventType,
      payloadRedacted: redactPayload(payload),
    },
  });

  if (eventType === "charge.success" || eventType === "payment.succeeded") {
    const verified = await getPaymentAdapter("paystack").verify(reference).catch(() => null);
    if (!verified || verified.status !== "payment_verified" || verified.reference !== reference) {
      await db.webhookEvent.update({ where: { id: stored.id }, data: { status: "failed", processedAt: new Date() } });
      return { accepted: false, detail: "Paystack verification did not confirm success" };
    }
    await confirmPaymentSuccess(intent.id, {
      amountMinor: verified.amountMinor,
      currency: verified.currency,
      gatewayFeeMinor: verified.feeMinor,
    });
  } else if (eventType === "charge.failed") {
    await markPaymentFailed(intent.id);
  }

  await db.webhookEvent.update({ where: { id: stored.id }, data: { status: "processed", processedAt: new Date() } });
  return { accepted: true, detail: `processed ${eventType}` };
}
