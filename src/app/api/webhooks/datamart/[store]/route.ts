import { NextRequest } from "next/server";
import { err, ok } from "@/lib/api";
import { processSupplierWebhook } from "@/lib/webhooks";

/**
 * POST /api/webhooks/datamart/:store - DataMart Store API events
 * (order.created, order.completed, order.failed, order.refunded...).
 * HMAC-SHA256 over the raw JSON body in the X-DataMart-Signature header
 * (documented); the legacy X-Webhook-Signature name is still accepted so
 * older portal configurations keep working. Events are stored and
 * deduplicated before processing. DataMart does not retry deliveries, so we
 * always acknowledge quickly and process inline (section 10.1).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ store: string }> }) {
  try {
    const { store } = await params;
    if (store !== "simple" && store !== "full") return err("Unknown store", 404);
    const rawBody = await req.text();
    const signature = req.headers.get("x-datamart-signature") ?? req.headers.get("x-webhook-signature");
    const result = await processSupplierWebhook({ store, rawBody, signature });
    return ok(result);
  } catch (e) {
    console.error("[webhook:datamart]", e instanceof Error ? e.message : e);
    return err("Webhook processing error", 500);
  }
}
