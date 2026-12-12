import { NextRequest } from "next/server";
import { createHmac } from "node:crypto";
import { db } from "@/lib/db";
import { err, ok, readJson } from "@/lib/api";
import { processPaymentWebhook } from "@/lib/webhooks";

/**
 * POST /api/mock/payment - SANDBOX ONLY. Simulates the hosted gateway outcome:
 * builds a signed webhook payload (HMAC-SHA256 with MOCK_WEBHOOK_SECRET) and runs
 * it through the same verified webhook pipeline the real gateway would use.
 * No card data is accepted, stored or processed here.
 */
export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === "production" && process.env.PAYMENT_PROVIDER === "paystack") {
    return err("Mock gateway is disabled while PAYMENT_PROVIDER=paystack", 403);
  }
  const body = await readJson<{ reference?: string; outcome?: "success" | "failure" }>(req);
  const reference = body.reference ?? "";
  const order = await db.internalOrder.findUnique({
    where: { publicReference: reference },
    include: { intents: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
  if (!order || order.intents.length === 0) return err("Order not found", 404);
  const intent = order.intents[0];

  const event =
    body.outcome === "failure"
      ? { event: "charge.failed", data: { reference: intent.providerReference, amount: intent.amountMinor, currency: intent.currency } }
      : { event: "charge.success", id: `mock-evt-${intent.providerReference}-${Date.now()}`, data: { reference: intent.providerReference, amount: intent.amountMinor, currency: intent.currency } };

  const rawBody = JSON.stringify(event);
  const signature = createHmac("sha256", process.env.MOCK_WEBHOOK_SECRET ?? "mock-webhook-secret").update(rawBody, "utf8").digest("hex");

  const result = await processPaymentWebhook({ provider: "mock", rawBody, signature });
  return ok(result);
}
