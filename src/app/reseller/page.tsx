import Link from "next/link";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { StatCard, PaymentPill, SupplierPill } from "@/components/ui";
import { formatGHC } from "@/lib/money";
import { maskPhone } from "@/lib/phone";
import { StoreLinkCard } from "@/components/store-link-card";
import { resellerAvailableBalanceMinor } from "@/lib/profit";
import { resellerRealizedOrderLedgerRows } from "@/lib/profit";
import { repairCompletedOrderFinancials, repairMissingResellerProfits } from "@/lib/routing";
import { syncStoreTransactionsForReseller } from "@/lib/store-transactions";

export const dynamic = "force-dynamic";

const ICONS = {
  users: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM5.5 21a6.5 6.5 0 0 1 13 0",
  bag: "M6 7h12l1 13a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1L6 7ZM9 10V6a3 3 0 0 1 6 0v4",
  cash: "M12 2v20M17 7H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6",
  coin: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v10",
};

export default async function ResellerOverview() {
  const user = await getSessionUser();
  if (!user) return null;
  const reseller = await db.reseller.findUnique({ where: { userId: user!.id } });
  if (!reseller) return null;

  // Live money check: confirm this agent's pending store-handoff payments
  // against the store's authenticated transaction feed before showing numbers.
  await syncStoreTransactionsForReseller(reseller.id).catch(() => null);
  await repairCompletedOrderFinancials(20, reseller.id).catch(() => null);
  await repairMissingResellerProfits(100, reseller.id).catch(() => null);

  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const [customers, orders, verifiedOrderCount, completedCount, allOrderCount, monthSales, earningsRows, availableMinor] = await Promise.all([
    db.customer.count({ where: { resellerId: reseller.id } }),
    db.internalOrder.findMany({
      where: { resellerId: reseller.id, paymentStatus: "payment_verified" },
      orderBy: { createdAt: "desc" },
      take: 8,
      include: { customer: { select: { normalizedPhone: true } } },
    }),
    db.internalOrder.count({ where: { resellerId: reseller.id, paymentStatus: "payment_verified" } }),
    db.internalOrder.count({ where: { resellerId: reseller.id, paymentStatus: "payment_verified", supplierStatus: "completed" } }),
    db.internalOrder.count({ where: { resellerId: reseller.id } }),
    db.internalOrder.aggregate({ where: { resellerId: reseller.id, paymentStatus: "payment_verified", createdAt: { gte: monthStart } }, _sum: { sellingPriceMinor: true } }),
    resellerRealizedOrderLedgerRows(reseller.id),
    resellerAvailableBalanceMinor(reseller.id),
  ]);
  const totalEarningsMinor = earningsRows.reduce((sum, row) => sum + row.creditMinor - row.debitMinor, 0);
  const monthGross = monthSales._sum.sellingPriceMinor ?? 0;

  return (
    <div className="space-y-7">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="My customers" value={String(customers)} hint="Linked by agent code" icon={ICONS.users} />
        <StatCard label="Verified orders" value={String(verifiedOrderCount)} hint={`${allOrderCount} total · ${completedCount} delivered`} icon={ICONS.bag} />
        <StatCard label="Sales this month" value={formatGHC(monthGross)} accent icon={ICONS.cash} />
            <StatCard label="Order earnings" value={formatGHC(totalEarningsMinor)} hint={`Available after Paystack verification: ${formatGHC(availableMinor)}`} icon={ICONS.coin} />
      </div>

      {/* Balance card */}
      <section className="balance-card rounded-2xl p-6 text-brand-navy shadow-dark">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-navy/10">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" /><path d="M16 12h4v4h-4a2 2 0 1 1 0-4Z" /></svg>
            </span>
            <div>
              <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-brand-navy/70">Available balance</p>
              <p className="text-3xl font-extrabold">{formatGHC(availableMinor)}</p>
            </div>
          </div>
          <div className="flex gap-3">
            <Link href="/reseller/earnings" className="inline-flex items-center gap-2 rounded-xl bg-brand-navy px-4 py-2.5 text-sm font-bold text-brand-gold shadow-card transition-transform hover:scale-[1.03]">
              View earnings
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            </Link>
            <Link href="/reseller/orders" className="inline-flex items-center gap-2 rounded-xl bg-white/70 px-4 py-2.5 text-sm font-bold text-brand-navy transition-colors hover:bg-white">My orders</Link>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1.5 text-xs font-bold text-brand-navy/80">
          <span>Commission rate: {(reseller.commissionBp / 100).toFixed(1)}%</span>
          <span>{completedCount} verified and delivered</span>
          <span>Order-ledger earnings: {formatGHC(totalEarningsMinor)}</span>
          <span>{Math.max(0, verifiedOrderCount - completedCount)} verified, not yet delivered</span>
        </div>
      </section>

      <StoreLinkCard username={reseller.username} storeName={reseller.storeName ?? `@${reseller.username}`} code={reseller.code} />

      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-white">Recent orders</h2>
          <Link href="/reseller/orders" className="text-sm font-bold text-brand-goldLight hover:underline">All orders</Link>
        </div>
        <div className="admin-card mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead className="border-b border-white/10 bg-white/5">
              <tr>
                <th className="th">Reference</th>
                <th className="th">Bundle</th>
                <th className="th">Customer</th>
                <th className="th">Amount</th>
                <th className="th">Payment</th>
                <th className="th">Fulfilment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {orders.map((o) => (
                <tr key={o.id} className="transition-colors hover:bg-white/5">
                  <td className="td font-bold"><Link href={`/orders/${o.publicReference}`} className="hover:text-brand-goldLight">{o.publicReference}</Link></td>
                  <td className="td whitespace-nowrap">{o.network} {o.capacityGb}GB</td>
                  <td className="td">{maskPhone(o.customer.normalizedPhone)}</td>
                  <td className="td font-semibold">{formatGHC(o.sellingPriceMinor)}</td>
                  <td className="td"><PaymentPill status={o.paymentStatus} dark /></td>
                  <td className="td"><SupplierPill status={o.supplierStatus} dark /></td>
                </tr>
              ))}
              {orders.length === 0 ? (
                <tr><td className="td text-slate-400" colSpan={6}>No orders yet — share your agent code to get started.</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
