import { db } from "@/lib/db";
import { ok, withAuth } from "@/lib/api";

/** GET /api/admin/routing/logs - inspect routing decisions (assignment, per-order, fallback). */
export const GET = withAuth(async () => {
  const decisions = await db.routingDecision.findMany({
    orderBy: { createdAt: "desc" },
    take: 60,
    include: { chosenSupplier: { select: { displayName: true } } },
  });
  return ok(
    decisions.map((d) => ({
      id: d.id,
      phase: d.phase,
      reason: d.reason,
      chosen: d.chosenSupplier?.displayName ?? null,
      candidates: d.candidates ? JSON.parse(d.candidates) : null,
      createdAt: d.createdAt,
    }))
  );
}, ["super_admin", "admin"]);
