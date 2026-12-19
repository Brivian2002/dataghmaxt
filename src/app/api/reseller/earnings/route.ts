import { db } from "@/lib/db";
import { err, ok, withAuth } from "@/lib/api";
import { requireResellerProfile, resellerForbidden } from "@/lib/reseller";
import { resellerAvailableBalanceMinor } from "@/lib/profit";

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
  const orderIds = entries.map((entry) => entry.orderId).filter((id): id is string => Boolean(id));
  const orders = await db.internalOrder.findMany({ where: { id: { in: orderIds } }, select: { id: true, sellingPriceMinor: true, basePriceMinor: true, paymentStatus: true } });
  const orderById = new Map(orders.map((order) => [order.id, order]));

  const [allOrderEntries, withdrawals, availableMinor, verifiedOrders] = await Promise.all([
    db.resellerEarningsLedger.findMany({ where: { resellerId: reseller.id, orderId: { not: null } }, select: { orderId: true, creditMinor: true, debitMinor: true, status: true } }),
    db.resellerEarningsLedger.aggregate({ where: { resellerId: reseller.id, orderId: null }, _sum: { debitMinor: true } }),
    resellerAvailableBalanceMinor(reseller.id),
    db.internalOrder.findMany({ where: { resellerId: reseller.id, paymentStatus: { in: ["payment_verified", "refunded", "chargeback"] } }, select: { id: true } }),
  ]);
  const verifiedIds = new Set(verifiedOrders.map((order) => order.id));
  const realizedRows = allOrderEntries.filter((entry) => entry.orderId && verifiedIds.has(entry.orderId));

  return ok({
    commissionBp: reseller.commissionBp,
    totalMinor: realizedRows.reduce((sum, entry) => sum + entry.creditMinor - entry.debitMinor, 0),
    withdrawnMinor: withdrawals._sum.debitMinor ?? 0,
    availableMinor,
    pendingMinor: realizedRows.filter((e) => e.status === "pending").reduce((a, e) => a + e.creditMinor - e.debitMinor, 0),
    entries: entries.map((e) => ({
      id: e.id,
      creditMinor: e.creditMinor,
      debitMinor: e.debitMinor,
      status: e.status,
      reference: e.reference,
      createdAt: e.createdAt,
      salePriceMinor: e.orderId ? orderById.get(e.orderId)?.sellingPriceMinor ?? null : null,
      basePriceMinor: e.orderId ? orderById.get(e.orderId)?.basePriceMinor ?? null : null,
      paymentStatus: e.orderId ? orderById.get(e.orderId)?.paymentStatus ?? "unknown" : null,
    })),
  });
}, ["reseller"]);
