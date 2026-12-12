import { db } from "@/lib/db";
import { err, ok, withAuth } from "@/lib/api";
import { requireResellerProfile, resellerForbidden } from "@/lib/reseller";

/** GET /api/reseller/earnings - platform-calculated commission ledger (section 9.4). */
export const GET = withAuth(async (_req, { user }) => {
  const reseller = await requireResellerProfile(user);
  if (!reseller) return resellerForbidden();

  const entries = await db.resellerEarningsLedger.findMany({
    where: { resellerId: reseller.id },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { reseller: { select: { commissionBp: true } } },
  });

  const totals = await db.resellerEarningsLedger.aggregate({
    where: { resellerId: reseller.id },
    _sum: { creditMinor: true },
  });

  return ok({
    commissionBp: reseller.commissionBp,
    totalMinor: totals._sum.creditMinor ?? 0,
    availableMinor: entries.filter((e) => e.status === "available").reduce((a, e) => a + e.creditMinor, 0),
    pendingMinor: entries.filter((e) => e.status === "pending").reduce((a, e) => a + e.creditMinor, 0),
    entries: entries.map((e) => ({
      id: e.id,
      creditMinor: e.creditMinor,
      status: e.status,
      reference: e.reference,
      createdAt: e.createdAt,
    })),
  });
}, ["reseller"]);
