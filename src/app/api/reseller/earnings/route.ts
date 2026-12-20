import { db } from "@/lib/db";
import { err, ok, withAuth } from "@/lib/api";
import { requireResellerProfile, resellerForbidden } from "@/lib/reseller";
import { resellerAvailableBalanceMinor } from "@/lib/profit";
import { resellerRealizedOrderLedgerRows } from "@/lib/profit";
import { repairCompletedOrderFinancials, repairMissingResellerProfits } from "@/lib/routing";
import { syncStoreTransactionsForReseller } from "@/lib/store-transactions";

/** GET /api/reseller/earnings - platform-calculated commission ledger (section 9.4). */
export const GET = withAuth(async (_req, { user }) => {
  const reseller = await requireResellerProfile(user);
  if (!reseller) return resellerForbidden();
  await repairCompletedOrderFinancials(20, reseller.id).catch(() => null);
  await repairMissingResellerProfits(100, reseller.id).catch(() => null);

  const entries = await db.resellerEarningsLedger.findMany({
    where: { resellerId: reseller.id },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { reseller: { select: { commissionBp: true } } },
  });
  const orderIds = entries.map((entry) => entry.orderId).filter((id): id is string => Boolean(id));
  const orders = await db.internalOrder.findMany({ where: { id: { in: orderIds } }, select: { id: true, sellingPriceMinor: true, basePriceMinor: true, paymentStatus: true, supplierStatus: true } });
  const orderById = new Map(orders.map((order) => [order.id, order]));

  const [realizedRows, withdrawals, availableMinor] = await Promise.all([
    resellerRealizedOrderLedgerRows(reseller.id),
    db.resellerEarningsLedger.aggregate({ where: { resellerId: reseller.id, orderId: null }, _sum: { debitMinor: true } }),
    resellerAvailableBalanceMinor(reseller.id),
  ]);

  return ok({
    commissionBp: reseller.commissionBp,
    totalMinor: realizedRows.reduce((sum, entry) => sum + entry.creditMinor - entry.debitMinor, 0),
    withdrawnMinor: withdrawals._sum.debitMinor ?? 0,
    availableMinor,
    pendingMinor: realizedRows.filter((e) => e.status === "pending").reduce((a, e) => a + e.creditMinor - e.debitMinor, 0),
    entries: entries.map((e) => {
      const order = e.orderId ? orderById.get(e.orderId) : null;
      const eligible = !e.orderId || order?.paymentStatus === "payment_verified";
      return {
        id: e.id,
        creditMinor: eligible ? e.creditMinor : 0,
        debitMinor: eligible ? e.debitMinor : 0,
        status: eligible ? e.status : "not_available",
        reference: e.reference,
        createdAt: e.createdAt,
        salePriceMinor: order?.sellingPriceMinor ?? null,
        basePriceMinor: order?.basePriceMinor ?? null,
        paymentStatus: order?.paymentStatus ?? (e.orderId ? "unknown" : null),
        supplierStatus: order?.supplierStatus ?? (e.orderId ? "unknown" : null),
      };
    }),
  });
}, ["reseller"]);

/** POST /api/reseller/earnings - manually sync payment handoffs and repair missing profit credits. */
export const POST = withAuth(async (_req, { user }) => {
  const reseller = await requireResellerProfile(user);
  if (!reseller) return resellerForbidden();
  const storeSync = await syncStoreTransactionsForReseller(reseller.id, { force: true }).catch((error) => ({ ok: false, checked: 0, verified: 0, credited: 0, detail: error instanceof Error ? error.message : "store sync failed" }));
  const financialRepair = await repairCompletedOrderFinancials(50, reseller.id);
  const missingProfitRepair = await repairMissingResellerProfits(100, reseller.id);
  return ok({ storeSync, financialRepair, missingProfitRepair });
}, ["reseller"]);
