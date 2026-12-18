import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { writeAudit } from "@/lib/audit";

/** GET /api/admin/product-override - list all storefront product overrides. */
export const GET = withAuth(async () => {
  const rows = await db.productOverride.findMany({ orderBy: { updatedAt: "desc" } });
  return ok(rows);
}, ["super_admin", "admin"]);

/** PUT /api/admin/product-override - upsert an override (hide/show or price override). */
export const PUT = withAuth(async (req: NextRequest, { user }) => {
  const body = await readJson<{ sku?: string; hidden?: boolean; priceOverrideMinor?: number | null; agentPriceMinor?: number | null; note?: string }>(req);
  const sku = (body.sku ?? "").trim().toUpperCase();
  if (!/^[A-Z]+-[0-9.]+GB$/.test(sku) && !/^MTN-MASHUP-[0-9]+MB$/.test(sku)) return err("Invalid SKU (expected e.g. MTN-1GB or MTN-MASHUP-511MB)");

  const existing = await db.productOverride.findUnique({ where: { sku } });
  const product = await db.product.findUnique({ where: { sku }, select: { sellingPriceMinor: true, agentPriceMinor: true } });
  // The admin screen can be showing a live customer-store price that is newer
  // than Product.sellingPriceMinor. Agent-rate saves carry that displayed
  // customer price as the override, so validate against it instead of a stale
  // synced value.
  const requestedCustomerPrice = typeof body.priceOverrideMinor === "number" && body.priceOverrideMinor > 0
    ? Math.round(body.priceOverrideMinor)
    : null;
  const customerPriceMinor = requestedCustomerPrice
    ?? (existing?.priceOverrideMinor && existing.priceOverrideMinor > 0 ? existing.priceOverrideMinor : product?.sellingPriceMinor ?? 0);
  if (requestedCustomerPrice !== null && requestedCustomerPrice > 10000000) {
    return err("Customer price is outside the allowed range.", 400);
  }
  if (Object.prototype.hasOwnProperty.call(body, "agentPriceMinor") && body.agentPriceMinor !== null && (typeof body.agentPriceMinor !== "number" || !Number.isFinite(body.agentPriceMinor) || body.agentPriceMinor <= 0 || body.agentPriceMinor > customerPriceMinor)) {
    return err("Agent price must be greater than zero and no higher than the current customer price.", 400);
  }
  const data: { hidden: boolean; priceOverrideMinor: number | null; note: string | null; updatedBy: string } = {
    hidden: typeof body.hidden === "boolean" ? body.hidden : existing?.hidden ?? false,
    priceOverrideMinor:
      body.priceOverrideMinor === null
        ? null
        : typeof body.priceOverrideMinor === "number" && body.priceOverrideMinor > 0 && body.priceOverrideMinor <= 10000000
          ? Math.round(body.priceOverrideMinor)
          : existing?.priceOverrideMinor ?? null,
    note: typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 300) : existing?.note ?? null,
    updatedBy: user.id,
  };

  const saved = await db.productOverride.upsert({ where: { sku }, update: data, create: { sku, ...data } });
  if (product && Object.prototype.hasOwnProperty.call(body, "agentPriceMinor")) {
    const agentPriceMinor =
      body.agentPriceMinor === null
        ? null
        : Math.round(Number(body.agentPriceMinor));
    await db.product.update({ where: { sku }, data: { agentPriceMinor } });
  }
  await writeAudit({ actorId: user.id, action: "product_override.upsert", entityType: "product_override", entityId: sku, oldValue: existing, newValue: saved });
  return ok(saved);
}, ["super_admin", "admin"]);
