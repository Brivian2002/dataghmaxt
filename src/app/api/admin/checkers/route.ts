import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { normalizeGhanaPhone, detectNetwork } from "@/lib/phone";
import { checkersProducts, checkersPurchase, checkersBulkPurchase, checkersOrderStatus, checkersBalance, developerBalance } from "@/lib/datamart";
import { writeAudit } from "@/lib/audit";

const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function newCheckerReference(): string {
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += REF_ALPHABET[b % REF_ALPHABET.length];
  return `DGH-C-${s}`;
}

/**
 * GET /api/admin/checkers - live products, wallet balances and local history.
 * POST /api/admin/checkers - buy 1-20 WAEC/BECE cards. The serial + PIN are
 * stored here AND delivered to the customer by DataMart's own SMS (skipSms
 * stays false - that is the documented SMS delivery path).
 */
export const GET = withAuth(async () => {
  const [products, purchases, checkerWallet, devWallet] = await Promise.all([
    checkersProducts().catch(() => ({ ok: false, httpStatus: null, code: "error", message: "unavailable", data: null })),
    db.checkerPurchase.findMany({ orderBy: { createdAt: "desc" }, take: 50 }),
    checkersBalance().catch(() => ({ ok: false, httpStatus: null, code: "error", message: "unavailable", data: null })),
    developerBalance().catch(() => ({ ok: false, httpStatus: null, code: "error", message: "unavailable", data: null })),
  ]);
  return ok({
    products: products.ok ? products.data : null,
    productsNote: products.ok ? null : products.message,
    purchases,
    checkerWallet: checkerWallet.ok ? checkerWallet.data : null,
    developerWallet: devWallet.ok ? devWallet.data : null,
  });
}, ["super_admin", "admin"]);

export const POST = withAuth(async (req: NextRequest, { user }) => {
  const body = await readJson<{ checkerType?: string; phoneNumber?: string; quantity?: number; recheckReference?: string }>(req);

  // Re-read an existing purchase (serial/PIN recovery from the upstream).
  if (body.recheckReference) {
    const local = await db.checkerPurchase.findUnique({ where: { publicReference: body.recheckReference } });
    if (!local) return err("Purchase not found", 404);
    const status = await checkersOrderStatus(body.recheckReference);
    if (status.ok && status.data) {
      const d = status.data as { serialNumber?: string; pin?: string; orderStatus?: string };
      const updated = await db.checkerPurchase.update({
        where: { id: local.id },
        data: {
          serialNumber: d.serialNumber ?? local.serialNumber,
          pin: d.pin ?? local.pin,
          status: d.orderStatus === "completed" ? "completed" : local.status,
          upstreamNote: `upstream: ${d.orderStatus ?? "unknown"}`,
          updatedAt: new Date(),
        },
      });
      return ok({ purchase: updated, detail: "Serial/PIN refreshed from DataMart" });
    }
    return err(status.message ?? "Upstream status unavailable", 502, "upstream_unavailable");
  }

  const checkerType = (body.checkerType ?? "").trim().toUpperCase();
  if (! ["WAEC", "BECE"].includes(checkerType)) return err("Choose WAEC or BECE", 422, "invalid_checker_type");
  const phone = normalizeGhanaPhone(body.phoneNumber ?? "");
  if (!phone) return err("A valid Ghana phone number is required", 422, "invalid_phone");
  if (detectNetwork(phone) === null) return err("That number is not a recognised Ghana network", 422, "invalid_network");
  const quantity = Math.min(20, Math.max(1, Math.round(Number(body.quantity) || 1)));

  const reference = newCheckerReference();
  const local = await db.checkerPurchase.create({
    data: {
      publicReference: reference,
      checkerType,
      recipient: phone,
      quantity,
      priceMinor: 0,
      status: "pending",
    },
  });

  const input = { checkerType, phoneNumber: `0${phone.slice(4)}`, ref: reference, skipSms: false };
  const result = quantity > 1 ? await checkersBulkPurchase({ ...input, quantity }) : await checkersPurchase(input);

  if (!result.ok) {
    const retryable = result.code === "network_error" || result.httpStatus === null || (result.httpStatus ?? 500) >= 500 || result.httpStatus === 429;
    await db.checkerPurchase.update({
      where: { id: local.id },
      data: { status: retryable ? "pending" : "failed", upstreamNote: result.message ?? result.code ?? "purchase failed", updatedAt: new Date() },
    });
    return err(result.message ?? "Checker purchase failed - nothing charged when the request did not go through", 502, "purchase_failed");
  }

  const d = result.data as {
    reference?: string;
    serialNumber?: string;
    pin?: string;
    price?: number;
    cards?: Array<{ reference?: string; serialNumber?: string; pin?: string; price?: number }>;
    totalCost?: number;
    pricePerCard?: number;
  };
  const cards = Array.isArray(d.cards) && d.cards.length ? d.cards : [{ reference: d.reference, serialNumber: d.serialNumber, pin: d.pin, price: d.price }];
  const priceMinor = Math.round(((d.totalCost ?? d.price ?? (d.pricePerCard ? d.pricePerCard * quantity : 0)) || 0) * 100);

  const updated = await db.checkerPurchase.update({
    where: { id: local.id },
    data: {
      serialNumber: cards.map((c) => c.serialNumber ?? "").filter(Boolean).join(", ") || null,
      pin: cards.map((c) => c.pin ?? "").filter(Boolean).join(", ") || null,
      upstreamRef: d.reference ?? reference,
      priceMinor,
      status: "completed",
      upstreamNote: `${cards.length} card(s); PIN delivered to the customer by DataMart SMS`,
      updatedAt: new Date(),
    },
  });
  await writeAudit({ actorId: user.id, action: "checker.purchased", entityType: "checker_purchase", entityId: local.id, newValue: { checkerType, quantity, priceMinor } });
  return ok({ purchase: updated, cards, detail: `${quantity} ${checkerType} card(s) bought; DataMart SMS delivered the PIN to the customer` }, 201);
}, ["super_admin", "admin"]);
