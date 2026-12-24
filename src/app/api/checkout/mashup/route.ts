import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withPublic } from "@/lib/api";
import { normalizeGhanaPhone, detectNetwork } from "@/lib/phone";
import { fetchMashupPackages } from "@/lib/current-store";
import { newMashupReference } from "@/lib/mashup";
import { activeResellerByCode, effectiveResellerMashupPriceMinor } from "@/lib/storefront-pricing";

/**
 * POST /api/checkout/mashup
 * MTN MashUp purchase chain (Part 1 requirement 2):
 *   live DataMart MashUp feed -> dynamic package selection -> the platform's
 *   own Paystack hosted checkout -> dispatch via the developer API on payment
 *   confirmation -> tracked with the same 4-stage tracker.
 *
 * WhatsApp ordering is NOT part of this flow.
 */
export const POST = withPublic(async (req: NextRequest) => {
  const body = await readJson<{ dataMb?: number; phone?: string; recipientName?: string; receiptEmail?: string; resellerCode?: string }>(req);
  const phone = normalizeGhanaPhone(body.phone ?? "");
  if (!phone) return err("A valid MTN phone number is required");
  const receiptEmail = typeof body.receiptEmail === "string" ? body.receiptEmail.trim() : "";
  if (receiptEmail && (receiptEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(receiptEmail))) {
    return err("Enter a valid email address for your receipt.", 422, "invalid_receipt_email");
  }
  if (detectNetwork(phone) !== "MTN") {
    return err("MTN MashUp packages work on MTN numbers only. Please choose a standard bundle for other networks.", 422, "not_mtn");
  }

  const dataMb = Number(body.dataMb);
  if (!Number.isFinite(dataMb) || dataMb <= 0) return err("Choose a MashUp package first", 422, "package_required");

  // Live package data from the documented feed (synced fallback inside).
  const packages = await fetchMashupPackages();
  const offer = packages.find((p) => p.dataMb === dataMb);
  if (!offer) return err("That MashUp package is no longer available. Please pick another one.", 409, "package_unavailable");

  // comboCost identifies the package for POST /mashup/purchase. It comes from
  // the live feed row or the synced MashupOffer row (propagated by both the
  // runtime feed parser and the build sync). If it is missing we cannot
  // dispatch - fail honestly instead of guessing.
  const comboCost = Number(offer.comboCost);
  if (!Number.isFinite(comboCost) || comboCost <= 0) {
    return err("This MashUp package cannot be ordered online right now. Please try another package.", 503, "package_not_orderable");
  }

  const secret = process.env.PAYSTACK_SECRET_KEY ?? "";
  if (!secret) {
    return err(
      "Online MashUp checkout is being activated. Standard bundles are available right now on the Buy page.",
      503,
      "mashup_checkout_unavailable"
    );
  }

  const reference = newMashupReference();
  // Storefront attribution and price are resolved from the database, never from
  // the amount or price sent by the browser.
  const reseller = await activeResellerByCode(body.resellerCode);
  const resellerId = reseller?.id ?? null;
  const basePriceMinor = offer.priceMinor;
  const sellingPriceMinor = reseller
    ? (await effectiveResellerMashupPriceMinor(reseller.code, offer.dataMb, basePriceMinor)) ?? basePriceMinor
    : basePriceMinor;
  const order = await db.mashupOrder.create({
    data: {
      publicReference: reference,
      customerPhone: phone,
      recipient: phone,
      recipientName: body.recipientName?.trim() || null,
      comboCost,
      dataMb: offer.dataMb,
      onnetMinutes: offer.onnetMinutes,
      offnetMinutes: offer.offnetMinutes,
      sms: offer.sms,
      validityDays: offer.validityDays,
      sellingPriceMinor,
      basePriceMinor: reseller ? basePriceMinor : null,
      resellerId,
    },
  });

  try {
    const emailLocal = phone.replace(/\D/g, "");
    const res = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        email: receiptEmail || `mashup_${emailLocal}@dataghmart.com`,
        amount: sellingPriceMinor, // pesewas
        currency: "GHS",
        reference,
        // Keep the Paystack return on the same DataGHmart host that started
        // this checkout, even if APP_BASE_URL still points at an old domain.
        callback_url: `${req.nextUrl.origin}/track?ref=${encodeURIComponent(reference)}`,
        channels: ["card", "mobile_money"],
        metadata: { product: "mtn_mashup", dataMb: offer.dataMb, recipient: phone },
      }),
      signal: AbortSignal.timeout(15000),
    });
    const result = (await res.json().catch(() => ({}))) as { status?: boolean; message?: string; data?: { authorization_url?: string } };
    if (!res.ok || !result.status || !result.data?.authorization_url) {
      await db.mashupOrder.update({ where: { id: order.id }, data: { paymentStatus: "payment_failed", upstreamNote: result.message ?? `paystack_${res.status}` } });
      return err("Could not open secure checkout. Please try again.", 502, "checkout_unavailable");
    }
    return ok({ reference, checkoutUrl: result.data.authorization_url, amountMinor: sellingPriceMinor, provider: "paystack_hosted" }, 201);
  } catch (e) {
    await db.mashupOrder.update({ where: { id: order.id }, data: { paymentStatus: "payment_failed", upstreamNote: e instanceof Error ? e.message : "checkout error" } });
    return err("Could not open secure checkout - please try again", 502, "checkout_unavailable");
  }
});
