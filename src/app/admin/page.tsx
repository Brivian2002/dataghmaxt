import Link from "next/link";
import { db } from "@/lib/db";
import { StatCard, HealthPill, NetworkDot, PaymentPill, SupplierPill } from "@/components/ui";
import { formatGHS } from "@/lib/money";
import { maskPhone } from "@/lib/phone";
import { AdminAgentEarnings } from "@/components/admin-agent-earnings";
import { NetworkAvailabilityControls } from "@/components/network-availability-controls";
import { computeOrderMoney, ledgerByOrder } from "@/lib/finance";

export default async function AdminOverview() {
  const [customers, orders, confirmedOrders, suppliers, recentOrders, owedWithdrawals, owedPayouts] = await Promise.all([
    db.customer.count(),
    db.internalOrder.count(),
    db.internalOrder.count({ where: { paymentStatus: "payment_verified" } }),
    db.supplier.findMany({ orderBy: { createdAt: "asc" } }),
    db.internalOrder.findMany({
      orderBy: { createdAt: "desc" },
      take: 6,
      include: { customer: { select: { normalizedPhone: true } }, actualSupplier: { select: { displayName: true } } },
    }),
    db.withdrawalRequest.aggregate({ where: { status: { in: ["pending", "approved", "queued", "processing", "review"] } }, _sum: { amountMinor: true } }),
    db.adminPayout.aggregate({ where: { status: { in: ["pending", "processing", "review"] } }, _sum: { amountMinor: true } }),
  ]);

  const financialOrders = await db.internalOrder.findMany({
    where: { adminDeletedAt: null, paymentStatus: { in: ["payment_verified", "refunded", "chargeback"] } },
    select: { id: true, resellerId: true, sellingPriceMinor: true, basePriceMinor: true, costPriceMinor: true },
  });
  const financialLedger = await ledgerByOrder(financialOrders.map((o) => o.id));
  let grossSalesMinor = 0; let knownProfitMinor = 0; let agentProfitMinor = 0; let directProfitMinor = 0; let unknownProfitOrders = 0;
  for (const order of financialOrders) {
    const money = computeOrderMoney(order, financialLedger.get(order.id) ?? []);
    grossSalesMinor += money.saleMinor;
    if (money.adminProfitMinor == null) { unknownProfitOrders++; continue; }
    knownProfitMinor += money.adminProfitMinor;
    if (order.resellerId) agentProfitMinor += money.adminProfitMinor;
    else directProfitMinor += money.adminProfitMinor;
  }

  const pending = await db.internalOrder.count({ where: { supplierStatus: { in: ["dispatch_pending", "supplier_processing"] } } });
  const unresolved = await db.supplierOrderAttempt.count({ where: { status: { in: ["ambiguous", "duplicate_pending", "submitted"] } } });

  const supplierCards = [];
  for (const s of suppliers) {
    const snapshot = await db.walletSnapshot.findFirst({ where: { supplierId: s.id }, orderBy: { capturedAt: "desc" } });
    const [assigned, orderCount] = await Promise.all([
      db.customerSupplierAssignment.count({ where: { supplierId: s.id } }),
      db.internalOrder.count({ where: { actualSupplierId: s.id } }),
    ]);
    supplierCards.push({ s, snapshot, assigned, orderCount });
  }

  const payoutsOwedMinor = (owedWithdrawals._sum.amountMinor ?? 0) + (owedPayouts._sum.amountMinor ?? 0);
  const enabledSuppliers = suppliers.filter((supplier) => supplier.enabled).length;

  return (
    <div className="dashboard-overview space-y-3 sm:space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <div className="min-w-0"><p className="section-eyebrow">ADMIN OVERVIEW</p><h1 className="admin-head mt-1">Store overview</h1></div>
        <div className="flex shrink-0 flex-wrap gap-2"><Link href="/admin/docs" className="btn-outline-dark btn-sm">Guide</Link><Link href="/admin/resellers" className="btn-gold btn-sm shrink-0">Resellers →</Link></div>
      </header>

      <NetworkAvailabilityControls endpoint="/api/admin/network-availability" />

      <section aria-label="Store performance" className="grid min-w-0 grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
        <StatCard label="Customers" value={String(customers)} tone="blue" icon="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM20 8v6M23 11h-6" />
        <StatCard label="Confirmed orders" value={String(confirmedOrders)} hint={`${orders} total`} tone="purple" icon="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4H6ZM3 6h18" />
        <StatCard label="Verified net sales" value={formatGHS(grossSalesMinor)} hint="After refunds" accent tone="gold" icon="M2 6h20v12H2zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z" />
        <StatCard label="Platform profit" value={formatGHS(knownProfitMinor)} hint={unknownProfitOrders ? `${unknownProfitOrders} need cost data` : "All costs known"} tone="green" icon="M3 17 9 11l4 4 8-9M15 6h6v6" />
      </section>

      <section className="balance-card dashboard-highlight rounded-2xl p-3 text-brand-navy shadow-dark sm:p-5" aria-label="Payouts owed">
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-brand-navy/70">Payouts owed</p>
            <p className="mt-1 text-2xl font-black leading-none sm:text-3xl">{formatGHS(payoutsOwedMinor)}</p>
          </div>
          <Link href="/admin/platform-payouts" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand-navy px-3.5 py-2 text-xs font-extrabold text-brand-gold shadow-sm transition-colors hover:bg-slate-900">Review payouts <span aria-hidden="true">→</span></Link>
        </div>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[11px] font-semibold text-brand-navy/75 sm:mt-3">
          <span>Reseller withdrawals {formatGHS(owedWithdrawals._sum.amountMinor ?? 0)}</span>
          <span>Platform payouts {formatGHS(owedPayouts._sum.amountMinor ?? 0)}</span>
          <span>Awaiting settlement</span>
        </div>
      </section>

      <section aria-label="Operational snapshot" className="admin-card grid grid-cols-1 gap-2.5 p-2.5 sm:grid-cols-3 sm:gap-3 sm:p-4">
        <Link href="/admin/orders" className="dashboard-quick-stat rounded-xl border border-white/5 bg-white/[0.025] p-2.5 transition-colors hover:border-brand-gold/30 hover:bg-white/[0.05] sm:p-3">
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Pending dispatch</span><span className="mt-1 block text-lg font-extrabold text-white">{pending}</span>
        </Link>
        <Link href="/admin/orders" className="dashboard-quick-stat rounded-xl border border-white/5 bg-white/[0.025] p-2.5 transition-colors hover:border-brand-gold/30 hover:bg-white/[0.05] sm:p-3">
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Open attempts</span><span className="mt-1 block text-lg font-extrabold text-white">{unresolved}</span><span className="text-[10px] text-slate-500">{unresolved > 0 ? "Needs review" : "All clear"}</span>
        </Link>
        <Link href="/admin/suppliers" className="dashboard-quick-stat rounded-xl border border-white/5 bg-white/[0.025] p-2.5 transition-colors hover:border-brand-gold/30 hover:bg-white/[0.05] sm:p-3">
          <span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Suppliers enabled</span><span className="mt-1 block text-lg font-extrabold text-white">{enabledSuppliers}<span className="text-sm font-semibold text-slate-500"> / {suppliers.length}</span></span>
        </Link>
        <details className="dashboard-extra-metrics col-span-full">
          <summary className="flex min-h-10 cursor-pointer items-center rounded-lg px-3 text-xs font-bold text-slate-400 transition-colors hover:bg-white/[0.04] hover:text-white">More financial &amp; routing metrics</summary>
          <div className="grid grid-cols-1 gap-2 border-t border-white/10 pt-3 sm:grid-cols-3">
            <div className="rounded-lg bg-white/[0.025] p-3"><p className="text-[10px] font-bold uppercase text-slate-500">Agent profit</p><p className="mt-1 text-sm font-bold text-white">{formatGHS(agentProfitMinor)}</p></div>
            <div className="rounded-lg bg-white/[0.025] p-3"><p className="text-[10px] font-bold uppercase text-slate-500">Direct profit</p><p className="mt-1 text-sm font-bold text-white">{formatGHS(directProfitMinor)}</p></div>
            <div className="rounded-lg bg-white/[0.025] p-3"><p className="text-[10px] font-bold uppercase text-slate-500">Routing mode</p><p className="mt-1 text-sm font-bold text-white">Weighted</p><p className="mt-0.5 text-[10px] text-slate-500">{suppliers.map((s) => `${s.storeType} ${s.weight}%`).join(" · ")}</p></div>
          </div>
        </details>
      </section>

      <section aria-labelledby="supplier-health-title">
        <div className="flex items-center justify-between gap-3"><h2 id="supplier-health-title" className="text-base font-extrabold text-white sm:text-lg">Supplier health</h2><Link href="/admin/suppliers" className="inline-flex min-h-10 items-center px-2 text-xs font-bold text-brand-goldLight hover:underline sm:min-h-0 sm:px-0">Manage →</Link></div>
        <div className="mt-2 grid min-w-0 gap-2 sm:gap-3 md:grid-cols-2">
          {supplierCards.map(({ s, snapshot, assigned, orderCount }) => (
            <div key={s.id} className="admin-card min-w-0 p-3 sm:p-4">
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-extrabold text-white">{s.displayName}</p><p className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">{s.storeType} · {s.internalCode}</p></div><span className="shrink-0"><HealthPill status={s.healthStatus} dark /></span></div>
              <div className="mt-2 grid grid-cols-3 gap-2 text-center sm:mt-3">
                <div className="rounded-lg bg-white/[0.035] py-2"><p className="text-[9px] font-bold uppercase text-slate-500">Deposit</p><p className="mt-1 text-xs font-extrabold text-white">{formatGHS(snapshot?.depositMinor ?? 0)}</p></div>
                <div className="rounded-lg bg-white/[0.035] py-2"><p className="text-[9px] font-bold uppercase text-slate-500">Available</p><p className="mt-1 text-xs font-extrabold text-white">{formatGHS(snapshot?.earningsAvailableMinor ?? 0)}</p></div>
                <div className="rounded-lg bg-white/[0.035] py-2"><p className="text-[9px] font-bold uppercase text-slate-500">Pending</p><p className="mt-1 text-xs font-extrabold text-white">{formatGHS(snapshot?.earningsPendingMinor ?? 0)}</p></div>
              </div>
              <div className="mt-2.5 flex flex-wrap justify-between gap-x-3 gap-y-1 text-[10px] text-slate-400"><span>Weight {s.weight}% · {assigned} home customers</span><span>{orderCount} orders routed</span></div>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="recent-orders-title">
        <div className="flex items-center justify-between gap-3"><h2 id="recent-orders-title" className="text-base font-extrabold text-white sm:text-lg">Recent orders</h2><Link href="/admin/orders" className="inline-flex min-h-10 items-center px-2 text-xs font-bold text-brand-goldLight hover:underline sm:min-h-0 sm:px-0">All orders →</Link></div>
        <div className="admin-card mt-2 overflow-hidden divide-y divide-white/[0.07]">
          {recentOrders.length ? recentOrders.map((o) => (
            <Link key={o.id} href={`/orders/${o.publicReference}`} className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-2.5 gap-y-1.5 p-2.5 transition-colors hover:bg-white/[0.035] sm:flex sm:items-center sm:gap-3.5 sm:p-3 sm:px-4">
              <span className="row-span-2 self-start"><NetworkDot network={o.network} /></span>
              <div className="min-w-0 flex-1"><p className="truncate text-xs font-bold text-white">{o.network} {o.capacityGb}GB <span className="font-medium text-slate-500">· {maskPhone(o.customer.normalizedPhone)}</span></p><p className="mt-0.5 truncate font-mono text-[10px] text-slate-500">{o.publicReference}{o.actualSupplier ? ` · ${o.actualSupplier.displayName}` : ""}</p></div>
              <div className="col-start-2 flex min-w-0 flex-col items-start gap-1.5 sm:ml-auto sm:items-end"><p className="text-xs font-extrabold text-brand-goldLight">{formatGHS(o.sellingPriceMinor)}</p><div className="flex min-w-0 flex-wrap gap-1 sm:justify-end"><PaymentPill status={o.paymentStatus} dark /><SupplierPill status={o.supplierStatus} dark /></div></div>
            </Link>
          )) : <p className="p-4 text-sm text-slate-400">No recent orders.</p>}
        </div>
      </section>

      <details className="admin-card p-3 sm:p-4">
        <summary className="flex min-h-10 cursor-pointer list-none items-center text-xs font-bold text-slate-300 marker:hidden hover:text-white">Agent earnings &amp; profit recovery <span className="ml-1 text-slate-500">· Open controls</span></summary>
        <div className="mt-3"><AdminAgentEarnings /></div>
      </details>
    </div>
  );
}
