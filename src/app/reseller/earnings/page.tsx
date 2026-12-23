import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { StatCard, BadgeDark } from "@/components/ui";
import { formatGHS } from "@/lib/money";
import { resellerAvailableBalanceMinor } from "@/lib/profit";
import { resellerRealizedOrderLedgerRows } from "@/lib/profit";
import { repairCompletedOrderFinancials, repairMissingResellerProfits } from "@/lib/routing";
import { syncStoreTransactionsForReseller } from "@/lib/store-transactions";
import { ResellerEarningsSync } from "@/components/reseller-earnings-sync";

export const metadata = { title: "Earnings" };
export const dynamic = "force-dynamic";

export default async function ResellerEarningsPage() {
  const user = await getSessionUser();
  if (!user) return null;
  const reseller = await db.reseller.findUnique({ where: { userId: user?.id ?? "" } });
  if (!reseller) return null;

  // Live money check: confirm this agent's pending store-handoff payments
  // against the store's authenticated transaction feed before showing numbers.
  await syncStoreTransactionsForReseller(reseller.id).catch(() => null);
  await repairCompletedOrderFinancials(20, reseller.id).catch(() => null);
  await repairMissingResellerProfits(100, reseller.id).catch(() => null);

  const entries = await db.resellerEarningsLedger.findMany({
    where: { resellerId: reseller.id },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const orderEarnings = await resellerRealizedOrderLedgerRows(reseller.id);
  const orderIds = entries.map((entry) => entry.orderId).filter((id): id is string => Boolean(id));
  const orders = await db.internalOrder.findMany({ where: { id: { in: orderIds } }, select: { id: true, sellingPriceMinor: true, basePriceMinor: true, paymentStatus: true, supplierStatus: true } });
  const orderById = new Map(orders.map((order) => [order.id, order]));
  const verifiedLedger = orderEarnings;
  const total = verifiedLedger.reduce((sum, row) => sum + row.creditMinor - row.debitMinor, 0);
  const available = await resellerAvailableBalanceMinor(reseller.id);
  const pending = verifiedLedger.filter((e) => e.status === "pending").reduce((a, e) => a + e.creditMinor - e.debitMinor, 0);

  return (
    <div className="space-y-5 sm:space-y-6">
      <header><p className="section-eyebrow">Performance</p><h1 className="admin-head mt-1">Earnings</h1><p className="admin-sub mt-1">Verified order profit, available balance and ledger history.</p></header>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard label="Verified order earnings" value={formatGHS(total)} accent hint="Net of recorded order reversals" />
        <StatCard label="Available" value={formatGHS(available)} hint="Released immediately after payment verification" />
        <StatCard label="Pending" value={formatGHS(pending)} hint="Ledger entries awaiting posting" />
      </div>

      <ResellerEarningsSync />

      <section className="admin-card overflow-hidden" aria-label="Earnings ledger">
        <div className="divide-y divide-white/10 lg:hidden">
          {entries.map((e) => {
            const order = e.orderId ? orderById.get(e.orderId) : null;
            const eligible = !e.orderId || order?.paymentStatus === "payment_verified";
            const net = e.creditMinor - e.debitMinor;
            return <article key={e.id} className="min-w-0 space-y-3 p-4">
              <div className="flex min-w-0 items-start justify-between gap-3"><div className="min-w-0"><p className="text-sm font-extrabold text-white">{new Date(e.createdAt).toLocaleString("en-GB")}</p><p className="mt-1 break-all font-mono text-[11px] text-slate-400">{e.reference ?? "—"}</p></div><BadgeDark tone={eligible && e.status === "available" ? "success" : "warn"}>{eligible ? e.status : "not available"}</BadgeDark></div>
              <div className="grid grid-cols-2 gap-3 border-t border-white/10 pt-3">
                <div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Sale / base</p><p className="mt-1 text-xs font-semibold text-slate-200">{order ? `${formatGHS(order.sellingPriceMinor)} / ${order.basePriceMinor == null ? "base unknown" : formatGHS(order.basePriceMinor)}` : "—"}</p></div>
                <div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Recorded profit</p><p className="mt-1 text-xs font-semibold text-slate-200">{e.orderId ? (eligible ? formatGHS(net) : "Not available") : "—"}</p></div>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-white/[0.035] px-3 py-2"><span className="text-xs text-slate-400">Net ledger amount</span><span className="text-sm font-extrabold text-brand-goldLight">{eligible ? formatGHS(net) : "Not available"}</span></div>
            </article>;
          })}
          {entries.length === 0 ? <p className="p-5 text-sm text-slate-400">No earnings recorded yet — reseller profit appears as soon as Paystack confirms payment.</p> : null}
        </div>
        <div className="hidden overflow-x-auto lg:block">
        <table className="w-full min-w-[560px]">
          <thead className="border-b border-white/10 bg-white/5">
            <tr>
              <th className="th">Date</th>
              <th className="th">Sale / base</th>
              <th className="th">Recorded profit</th>
              <th className="th">Net ledger amount</th>
              <th className="th">Status</th>
              <th className="th">Reference</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {entries.map((e) => {
              const order = e.orderId ? orderById.get(e.orderId) : null;
              const eligible = !e.orderId || order?.paymentStatus === "payment_verified";
              const net = e.creditMinor - e.debitMinor;
              return (
                <tr key={e.id} className="hover:bg-white/5">
                  <td className="td text-xs">{new Date(e.createdAt).toLocaleString("en-GB")}</td>
                  <td className="td text-xs">{order ? `${formatGHS(order.sellingPriceMinor)} / ${order.basePriceMinor == null ? "base unknown" : formatGHS(order.basePriceMinor)}` : "—"}</td>
                  <td className="td text-xs">{e.orderId ? (eligible ? formatGHS(net) : "Not available") : "—"}</td>
                  <td className="td font-bold text-brand-goldHover">{eligible ? formatGHS(net) : "Not available"}</td>
                  <td className="td"><BadgeDark tone={eligible && e.status === "available" ? "success" : "warn"}>{eligible ? e.status : "not available"}</BadgeDark></td>
                  <td className="td text-xs">{e.reference ?? "—"}</td>
                </tr>
              );
            })}
            {entries.length === 0 ? (
              <tr><td className="td text-slate-400" colSpan={6}>No earnings recorded yet — reseller profit appears as soon as Paystack confirms payment.</td></tr>
            ) : null}
          </tbody>
        </table>
        </div>
      </section>

      <p className="text-xs text-slate-400">
        Profit totals use verified order-linked ledger credits net of reversals. Sale and base figures use the immutable checkout snapshot; missing snapshot values remain unknown, never replaced with today&apos;s catalogue price. The configured referral rate is {(reseller.commissionBp / 100).toFixed(1)}%.
      </p>
    </div>
  );
}
