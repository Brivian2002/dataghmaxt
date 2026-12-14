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
  const body = await readJson<{ sku?: string; hidden?: boolean; priceOverrideMinor?: number | null; note?: string }>(req);
  const sku = (body.sku ?? "").trim().toUpperCase();
  if (!/^[A-Z]+-[0-9.]+GB$/.test(sku)) return err("Invalid SKU (expected e.g. MTN-1GB)");

  const existing = await db.productOverride.findUnique({ where: { sku } });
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
  await writeAudit({ actorId: user.id, action: "product_override.upsert", entityType: "product_override", entityId: sku, oldValue: existing, newValue: saved });
  return ok(saved);
}, ["super_admin", "admin"]);
