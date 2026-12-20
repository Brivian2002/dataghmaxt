import { db } from "@/lib/db";
import { ok, withAuth } from "@/lib/api";
import { requireResellerProfile, resellerForbidden } from "@/lib/reseller";

/**
 * GET /api/reseller/team - the sub-agent tree under this reseller.
 * Each direct sub-agent shows status, storefront, their sales count and the
 * override earnings this reseller has received from them (company system).
 */
export const GET = withAuth(async (_req, { user }) => {
  const reseller = await requireResellerProfile(user);
  if (!reseller) return resellerForbidden();

  const subs = await db.reseller.findMany({
    where: { parentResellerId: reseller.id },
    orderBy: { createdAt: "desc" },
    include: { user: { select: { email: true } } },
  });

  const overrideEntries = await db.resellerEarningsLedger.findMany({
    where: { resellerId: reseller.id, reference: { startsWith: "override:" } },
  });

  // Match override rows to sub-agents through the referenced sale's owner.
  const overrideBySub = new Map<string, number>();
  for (const entry of overrideEntries) {
    if (!entry.orderId) continue;
    const order = await db.internalOrder.findUnique({ where: { id: entry.orderId }, select: { resellerId: true } });
    if (order?.resellerId) {
      overrideBySub.set(order.resellerId, (overrideBySub.get(order.resellerId) ?? 0) + entry.creditMinor);
    }
  }

  const counts = subs.length
    ? await db.internalOrder.groupBy({ by: ["resellerId"], where: { resellerId: { in: subs.map((s) => s.id) } }, _count: { _all: true }, _sum: { sellingPriceMinor: true } })
    : [];

  return ok({
    subAgents: subs.map((s) => ({
      id: s.id,
      storeName: s.storeName ?? `@${s.username}`,
      username: s.username,
      code: s.code,
      status: s.status,
      email: s.user.email,
      commissionBp: s.commissionBp,
      orders: counts.find((c) => c.resellerId === s.id)?._count._all ?? 0,
      salesMinor: counts.find((c) => c.resellerId === s.id)?._sum.sellingPriceMinor ?? 0,
      overrideEarnedMinor: overrideBySub.get(s.id) ?? 0,
      createdAt: s.createdAt,
    })),
    inviteLink: `${(process.env.APP_BASE_URL || "https://dataghmart.vercel.app").replace(/\/$/, "")}/register?type=reseller&ref=${encodeURIComponent(reseller.code)}`,
    totalOverrideMinor: overrideEntries.reduce((a, e) => a + e.creditMinor, 0),
    subAgentOverrideBp: reseller.subAgentOverrideBp,
  });
}, ["reseller"]);
