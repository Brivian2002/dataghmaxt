import { db } from "@/lib/db";
import { ok, withAuth } from "@/lib/api";

/** GET /api/admin/refunds - refund records review (section 8). */
export const GET = withAuth(async () => {
  const refunds = await db.refund.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { intent: { include: { order: { select: { publicReference: true } } } } },
  });
  return ok(
    refunds.map((r) => ({
      id: r.id,
      reference: r.intent.order.publicReference,
      amountMinor: r.amountMinor,
      reason: r.reason,
      providerReference: r.providerReference,
      status: r.status,
      createdAt: r.createdAt,
      completedAt: r.completedAt,
    }))
  );
}, ["super_admin", "admin"]);
