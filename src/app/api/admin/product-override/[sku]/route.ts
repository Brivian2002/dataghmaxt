import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, withAuth } from "@/lib/api";
import { writeAudit } from "@/lib/audit";

/** DELETE /api/admin/product-override/[sku] - reset a bundle to its upstream price & visibility. */
export const DELETE = withAuth<{ params: Promise<{ sku: string }> }>(async (_req, { params, user }) => {
  const { sku } = await params;
  const key = decodeURIComponent(sku).trim().toUpperCase();
  const existing = await db.productOverride.findUnique({ where: { sku: key } });
  if (!existing) return err("No override found for this SKU", 404);

  await db.productOverride.delete({ where: { sku: key } });
  await writeAudit({ actorId: user.id, action: "product_override.reset", entityType: "product_override", entityId: key, oldValue: existing });
  return ok({ reset: true });
}, ["super_admin", "admin"]);
