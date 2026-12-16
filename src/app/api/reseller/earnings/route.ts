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
  const orders = await db.internalOrder.findMany({ where: { id: { in: orderIds } }, select: { id: true, sku: true, sellingPriceMinor: true } });
  const products = await db.product.findMany({ where: { sku: { in: orders.map((order) => order.sku) } }, select: { sku: true, sellingPriceMinor: true } });
  const orderById = new Map(orders.map((order) => [order.id, order]));
  const baseBySku = new Map(products.map((product) => [product.sku, product.sellingPriceMinor]));

  const [totals, availableMinor] = await Promise.all([
    db.resellerEarningsLedger.aggregate({ where: { resellerId: reseller.id }, _sum: { creditMinor: true, debitMinor: true } }),
    resellerAvailableBalanceMinor(reseller.id),
  ]);

  return ok({
    commissionBp: reseller.commissionBp,
    totalMinor: totals._sum.creditMinor ?? 0,
    withdrawnMinor: totals._sum.debitMinor ?? 0,
    availableMinor,
    pendingMinor: entries.filter((e) => e.status === "pending").reduce((a, e) => a + e.creditMinor, 0),
    entries: entries.map((e) => ({
      id: e.id,
      creditMinor: e.creditMinor,
      status: e.status,
      reference: e.reference,
      createdAt: e.createdAt,
      salePriceMinor: e.orderId ? orderById.get(e.orderId)?.sellingPriceMinor ?? null : null,
      basePriceMinor: e.orderId ? baseBySku.get(orderById.get(e.orderId)?.sku ?? "") ?? null : null,
    })),
  });
}, ["reseller"]);
