import { NextRequest } from "next/server";
import { err, ok } from "@/lib/api";
import { processPaymentWebhook } from "@/lib/webhooks";

/**
 * POST /api/webhooks/payments/:provider - signed server-to-server payment events.
 * Raw body is read as text so HMAC verification matches byte-for-byte.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  try {
    const { provider } = await params;
    if (process.env.NODE_ENV === "production" && provider !== "paystack") return err("Only Paystack webhooks are enabled in production", 404);
    if (provider !== "paystack" && provider !== "mock") return err("Unknown provider", 404);
    const rawBody = await req.text();
    const signature =
      provider === "paystack" ? req.headers.get("x-paystack-signature") : req.headers.get("x-mock-signature");

    const result = await processPaymentWebhook({ provider, rawBody, signature });
    // Always 2xx unless unknown provider: delayed/duplicate callbacks are routine (6.6).
    return ok(result, result.accepted ? 200 : 200);
  } catch (e) {
    console.error("[webhook:payments]", e instanceof Error ? e.message : e);
    return err("Webhook processing error", 500);
  }
}
