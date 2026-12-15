import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { writeAudit } from "@/lib/audit";

/**
 * Reseller account management (Part 2: registration approval).
 * GET   -> all reseller stores with owner email, status, commission, order count.
 * PATCH -> activate (approve) / suspend a reseller. Suspended stores stop
 *          rendering publicly and lose dashboard access.
 */
export const GET = withAuth(async () => {
  const resellers = await db.reseller.findMany({
    orderBy: { createdAt: "desc" },
    include: { user: { select: { email: true } } },
  });
  const counts = await db.internalOrder.groupBy({ by: ["resellerId"], _count: { _all: true } });
  return ok({
    resellers: resellers.map((r) => ({
      id: r.id,
      email: r.user.email,
      storeName: r.storeName,
      username: r.username,
      code: r.code,
      status: r.status,
      commissionBp: r.commissionBp,
      orders: counts.find((c) => c.resellerId === r.id)?._count._all ?? 0,
      createdAt: r.createdAt,
    })),
  });
});

export const PATCH = withAuth(async (req: NextRequest, { user }) => {
  const body = await readJson<{ id?: string; action?: "approve" | "suspend"; commissionBp?: number }>(req);
  const id = body.id ?? "";
  const action = body.action;
  if (!id || !action) return err("id and action are required", 422);
  const reseller = await db.reseller.findUnique({ where: { id }, include: { user: true } });
  if (!reseller) return err("Reseller not found", 404);

  if (action === "approve") {
    await db.reseller.update({ where: { id }, data: { status: "active" } });
    await db.user.update({ where: { id: reseller.userId }, data: { status: "active" } });
  } else {
    await db.reseller.update({ where: { id }, data: { status: "suspended" } });
  }
  if (typeof body.commissionBp === "number" && body.commissionBp >= 0 && body.commissionBp <= 5000) {
    await db.reseller.update({ where: { id }, data: { commissionBp: Math.round(body.commissionBp) } });
  }
  await writeAudit({
    actorId: user.id,
    action: `reseller.${action}`,
    entityType: "reseller",
    entityId: id,
    newValue: { status: action === "approve" ? "active" : "suspended" },
  });
  return ok({ id, status: action === "approve" ? "active" : "suspended" });
}, ["super_admin", "admin"]);
