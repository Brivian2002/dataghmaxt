import Link from "next/link";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { NetworkDot, StatCard, PaymentPill, SupplierPill } from "@/components/ui";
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
    <div className="dashboard-overview min-w-0 space-y-3 sm:space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <div className="min-w-0"><p className="section-eyebrow">YOUR STORE</p><h1 className="admin-head mt-1">Overview</h1></div>
        <Link href="/reseller/store" className="btn-outline-dark btn-sm shrink-0">Edit storefront</Link>
      </header>

      <section aria-label="Store performance" className="grid min-w-0 grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
        <StatCard label="Customers" value={String(customers)} icon={ICONS.users} tone="blue" />
        <StatCard label="Orders" value={String(verifiedOrderCount)} hint={`${allOrderCount} total · ${completedCount} delivered`} icon={ICONS.bag} tone="purple" />
        <StatCard label="Sales this month" value={formatGHC(monthGross)} accent icon={ICONS.cash} tone="gold" />
        <StatCard label="Order earnings" value={formatGHC(totalEarningsMinor)} hint={`Available ${formatGHC(availableMinor)}`} icon={ICONS.coin} tone="green" />
      </section>

      <section className="balance-card dashboard-highlight rounded-2xl p-3 text-brand-navy shadow-dark sm:p-5" aria-label="Available balance">
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-brand-navy/70">Available balance</p>
            <p className="mt-1 text-3xl font-black leading-none sm:text-4xl">{formatGHC(availableMinor)}</p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Link href="/reseller/withdraw" className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-brand-navy px-3.5 py-2 text-xs font-extrabold text-brand-gold shadow-sm transition-colors hover:bg-slate-900">Withdraw <span aria-hidden="true">→</span></Link>
            <Link href="/reseller/earnings" className="inline-flex min-h-10 items-center justify-center rounded-lg border border-brand-navy/20 bg-white/45 px-3.5 py-2 text-xs font-bold text-brand-navy transition-colors hover:bg-white/70">Earnings</Link>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[11px] font-semibold text-brand-navy/75 sm:mt-3">
          <span>Total earned {formatGHC(totalEarningsMinor)}</span>
          <span>Commission {(reseller.commissionBp / 100).toFixed(1)}%</span>
          <span>{completedCount} delivered</span>
          <span>{Math.max(0, verifiedOrderCount - completedCount)} awaiting delivery</span>
        </div>
      </section>

      <StoreLinkCard username={reseller.username} storeName={reseller.storeName ?? `@${reseller.username}`} code={reseller.code} />

      <section aria-labelledby="recent-orders-title">
        <div className="flex items-center justify-between gap-3"><h2 id="recent-orders-title" className="text-base font-extrabold text-white sm:text-lg">Recent orders</h2><Link href="/reseller/orders" className="inline-flex min-h-10 items-center px-2 text-xs font-bold text-brand-goldLight hover:underline sm:min-h-0 sm:px-0">All orders →</Link></div>
        <div className="admin-card mt-2 overflow-hidden divide-y divide-white/[0.07]">
          {orders.length ? orders.map((o) => (
            <Link key={o.id} href={`/orders/${o.publicReference}`} className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2.5 gap-y-1.5 p-2.5 transition-colors hover:bg-white/[0.035] sm:flex sm:items-center sm:gap-3.5 sm:p-3 sm:px-4">
              <span className="row-span-2 self-start"><NetworkDot network={o.network} /></span>
              <div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-white">{maskPhone(o.customer.normalizedPhone)} <span className="font-medium text-slate-500">· {o.network} {o.capacityGb}GB</span></p><p className="mt-0.5 truncate font-mono text-[10px] text-slate-500">{o.publicReference} · {new Date(o.createdAt).toLocaleDateString("en-GB")}</p></div>
              <div className="col-start-2 flex min-w-0 flex-col items-start gap-1.5 sm:ml-auto sm:items-end"><p className="text-xs font-extrabold text-brand-goldLight">{formatGHC(o.sellingPriceMinor)}</p><div className="flex min-w-0 flex-wrap gap-1 sm:justify-end"><PaymentPill status={o.paymentStatus} dark /><SupplierPill status={o.supplierStatus} dark /></div></div>
            </Link>
          )) : <div className="p-4"><p className="text-sm font-semibold text-white">No orders yet</p><p className="mt-1 text-xs text-slate-400">Share your agent code to get started.</p></div>}
        </div>
      </section>
    </div>
  );
}
