import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { writeAudit } from "@/lib/audit";

/** PATCH /api/admin/suppliers/:id - enable/disable, weights, priority (audited). */
export const PATCH = withAuth<{ params: Promise<{ id: string }> }>(async (req, { params, user }) => {
  const { id } = await params;
  const supplier = await db.supplier.findUnique({ where: { id } });
  if (!supplier) return err("Supplier not found", 404);

  const body = await readJson<{ enabled?: boolean; weight?: number; priority?: number }>(req);
  const data: { enabled?: boolean; weight?: number; priority?: number } = {};
  if (typeof body.enabled === "boolean") data.enabled = body.enabled;
  if (typeof body.weight === "number" && body.weight >= 0 && body.weight <= 100) data.weight = Math.round(body.weight);
  if (typeof body.priority === "number" && body.priority >= -100 && body.priority <= 100) data.priority = Math.round(body.priority);
  if (Object.keys(data).length === 0) return err("Nothing to update");

  const updated = await db.supplier.update({ where: { id }, data });
  await writeAudit({ actorId: user.id, action: "supplier.update", entityType: "supplier", entityId: id, oldValue: { enabled: supplier.enabled, weight: supplier.weight, priority: supplier.priority }, newValue: data });

  return ok({ id: updated.id, enabled: updated.enabled, weight: updated.weight, priority: updated.priority });
}, ["super_admin", "admin"]);
