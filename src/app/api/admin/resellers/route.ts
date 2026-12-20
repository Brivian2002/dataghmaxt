import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { writeAudit } from "@/lib/audit";

/**
 * Reseller account management (Part 2: registration approval; org tree).
 * GET   -> all reseller stores with owner email, status, commission, parent,
 *          override share, earnings totals and order count.
 * PATCH -> activate (approve) / suspend; commission + sub-agent override
 *          share + parent assignment (the company tree).
 */
export const GET = withAuth(async () => {
  const resellers = await db.reseller.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      user: { select: { email: true } },
      parent: { select: { username: true, storeName: true } },
    },
  });
  const counts = await db.internalOrder.groupBy({ where: { adminDeletedAt: null }, by: ["resellerId"], _count: { _all: true } });
  const earnings = await db.resellerEarningsLedger.groupBy({ where: { status: { in: ["available", "held", "withdrawn"] } }, by: ["resellerId"], _sum: { creditMinor: true, debitMinor: true } });
  return ok({
    resellers: resellers.map((r) => {
      const sum = earnings.find((e) => e.resellerId === r.id)?._sum;
      return {
        id: r.id,
        email: r.user.email,
        storeName: r.storeName,
        storeLogoUrl: r.storeLogoUrl,
        username: r.username,
        code: r.code,
        status: r.status,
        commissionBp: r.commissionBp,
        subAgentOverrideBp: r.subAgentOverrideBp,
        parentUsername: r.parent ? r.parent.storeName ?? `@${r.parent.username}` : null,
        parentResellerId: r.parentResellerId,
        earnedMinor: (sum?.creditMinor ?? 0) - (sum?.debitMinor ?? 0),
        orders: counts.find((c) => c.resellerId === r.id)?._count._all ?? 0,
        createdAt: r.createdAt,
      };
    }),
  });
}, ["super_admin", "admin"]);

export const PATCH = withAuth(async (req: NextRequest, { user }) => {
  const body = await readJson<{
    id?: string;
    action?: "approve" | "suspend";
    commissionBp?: number;
    subAgentOverrideBp?: number;
    parentResellerId?: string | null;
  }>(req);
  const id = body.id ?? "";
  const action = body.action;
  if (!id) return err("id is required", 422);
  const reseller = await db.reseller.findUnique({ where: { id }, include: { user: true } });
  if (!reseller) return err("Reseller not found", 404);

  if (action === "approve") {
    await db.reseller.update({ where: { id }, data: { status: "active" } });
    await db.user.update({ where: { id: reseller.userId }, data: { status: "active" } });
  } else if (action === "suspend") {
    await db.reseller.update({ where: { id }, data: { status: "suspended" } });
  }
  if (typeof body.commissionBp === "number" && body.commissionBp >= 0 && body.commissionBp <= 5000) {
    await db.reseller.update({ where: { id }, data: { commissionBp: Math.round(body.commissionBp) } });
  }
  if (typeof body.subAgentOverrideBp === "number" && body.subAgentOverrideBp >= 0 && body.subAgentOverrideBp <= 10000) {
    await db.reseller.update({ where: { id }, data: { subAgentOverrideBp: Math.round(body.subAgentOverrideBp) } });
  }
  if (body.parentResellerId !== undefined) {
    if (body.parentResellerId === null || body.parentResellerId === "") {
      await db.reseller.update({ where: { id }, data: { parentResellerId: null } });
    } else if (body.parentResellerId !== id) {
      const parent = await db.reseller.findUnique({ where: { id: body.parentResellerId } });
      if (!parent) return err("Parent reseller not found", 404);
      // Prevent cycles: walk up the tree from the new parent.
      let cursor: string | null = parent.parentResellerId;
      let cycle = false;
      while (cursor) {
        if (cursor === id) { cycle = true; break; }
        const next = await db.reseller.findUnique({ where: { id: cursor } });
        cursor = next?.parentResellerId ?? null;
      }
      if (cycle) return err("That parent assignment would create a cycle", 422, "cycle");
      await db.reseller.update({ where: { id }, data: { parentResellerId: body.parentResellerId } });
    }
  }
  await writeAudit({
    actorId: user.id,
    action: `reseller.${action ?? "update"}`,
    entityType: "reseller",
    entityId: id,
    newValue: { status: action === "approve" ? "active" : action === "suspend" ? "suspended" : undefined, commissionBp: body.commissionBp, parentResellerId: body.parentResellerId, subAgentOverrideBp: body.subAgentOverrideBp },
  });
  return ok({ id, status: action === "approve" ? "active" : action === "suspend" ? "suspended" : reseller.status });
}, ["super_admin", "admin"]);
