import Link from "next/link";
import { db } from "@/lib/db";
import { StatCard, Badge } from "@/components/ui";
import { formatGHS } from "@/lib/money";
import { PAYMENT_STATUS, SUPPLIER_STATUS } from "@/lib/state";

export const metadata = { title: "Daily Operations" };

/** Ghana is UTC+0 year-round, so the business day is the UTC day. */
function dayBounds(dateStr?: string) {
  const base = dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr) ? new Date(`${dateStr}T00:00:00.000Z`) : new Date();
  const start = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate()));
  const end = new Date(start.getTime() + 24 * 3600 * 1000);
  return { start, end };
}

export default async function AdminDailyPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { date } = await searchParams;
  const { start, end } = dayBounds(date);
  const dayParam = start.toISOString().slice(0, 10);

  const [orders, mashup, checkers, withdrawals, ledger, newCustomers] = await Promise.all([
    db.internalOrder.findMany({
      where: { createdAt: { gte: start, lt: end } },
      orderBy: { createdAt: "desc" },
    }),
    db.mashupOrder.count({ where: { createdAt: { gte: start, lt: end } } }),
    db.checkerPurchase.count({ where: { createdAt: { gte: start, lt: end } } }),
    db.withdrawalRequest.findMany({ where: { createdAt: { gte: start, lt: end } } }),
    db.platformLedgerEntry.findMany({
      where: { createdAt: { gte: start, lt: end }, entryType: { in: ["supplier_cost", "gateway_fee", "commission"] } },
    }),
    db.customer.count({ where: { createdAt: { gte: start, lt: end } } }),
  ]);

  const revenue = orders.filter((o) => o.paymentStatus === PAYMENT_STATUS.PAYMENT_VERIFIED).reduce((a, o) => a + o.sellingPriceMinor, 0);
  const costs = ledger.reduce((a, e) => a + Math.max(0, -e.amountMinor), 0);
  const commission = ledger.filter((e) => e.entryType === "commission").reduce((a, e) => a + Math.max(0, -e.amountMinor), 0);
  const resellerOrders = orders.filter((o) => o.resellerId).length;
  const completed = orders.filter((o) => o.supplierStatus === SUPPLIER_STATUS.COMPLETED).length;
  const pendingWithdrawals = withdrawals.filter((w) => ["pending", "approved", "queued", "processing", "review"].includes(w.status)).reduce((a, w) => a + w.amountMinor, 0);

  const resellerIds = [...new Set(orders.map((o) => o.resellerId).filter((id): id is string => Boolean(id)))];
  const resellers = resellerIds.length
    ? await db.reseller.findMany({ where: { id: { in: resellerIds } }, select: { id: true, storeName: true, username: true } })
    : [];
  const resellerName = (id: string | null) => {
    if (!id) return "Direct";
    const r = resellers.find((x) => x.id === id);
    return r ? r.storeName ?? `@${r.username}` : "Agent";
  };

  // 7-day trend (ends on the selected day).
  const days: Array<{ day: string; orders: number; salesMinor: number }> = [];
  for (let i = 6; i >= 0; i--) {
    const s = new Date(start.getTime() - i * 24 * 3600 * 1000);
    const e = new Date(s.getTime() + 24 * 3600 * 1000);
    const [oCount, mashCount, chkCount] = await Promise.all([
      db.internalOrder.count({ where: { createdAt: { gte: s, lt: e } } }),
      db.mashupOrder.count({ where: { createdAt: { gte: s, lt: e } } }),
      db.checkerPurchase.count({ where: { createdAt: { gte: s, lt: e } } }),
    ]);
    days.push({ day: s.toISOString().slice(5, 10), orders: oCount + mashCount + chkCount, salesMinor: 0 });
  }
  const maxOrders = Math.max(1, ...days.map((d) => d.orders));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-brand-navy">Daily operations</h1>
          <p className="mt-1 text-sm text-brand-muted">Business day ending midnight Ghana time · {new Date(start).toDateString()}</p>
        </div>
        <div className="flex items-center gap-2">
          <Link href={`/admin/daily?date=${new Date(start.getTime() - 24 * 3600 * 1000).toISOString().slice(0, 10)}`} className="btn-outline btn-sm">← Previous day</Link>
          <Link href="/admin/daily" className="btn-outline btn-sm">Today</Link>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Orders today" value={String(orders.length + mashup + checkers)} hint={`${orders.length} bundles · ${mashup} MashUp · ${checkers} checkers`} accent />
        <StatCard label="Revenue (verified)" value={formatGHS(revenue)} hint={`${completed} delivered of ${orders.length}`} />
        <StatCard label="Agent commission" value={formatGHS(commission)} hint={`${resellerOrders} agent orders`} />
        <StatCard label="Costs (supplier + fees)" value={formatGHS(costs)} hint={`Gross platform margin: ${formatGHS(revenue - costs - commission)}`} />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="New customers" value={String(newCustomers)} />
        <StatCard label="Withdrawals requested" value={formatGHS(withdrawals.reduce((a, w) => a + w.amountMinor, 0))} hint={`${formatGHS(pendingWithdrawals)} still unsettled`} />
        <StatCard label="Delivered rate" value={`${orders.length ? Math.round((completed / orders.length) * 100) : 0}%`} hint="Bundles delivered today" />
      </div>

      {/* 7-day trend */}
      <div className="admin-card p-6">
        <p className="text-sm font-extrabold text-brand-navy">Last 7 days (orders + MashUp + checkers)</p>
        <div className="mt-4 flex items-end gap-3">
          {days.map((d) => (
            <div key={d.day} className="flex flex-1 flex-col items-center gap-1.5">
              <div className="flex h-28 w-full items-end justify-center rounded-t-lg bg-brand-mist">
                <div className="w-3/4 rounded-t-lg bg-gradient-to-t from-brand-gold to-brand-yellow" style={{ height: `${Math.max(6, Math.round((d.orders / maxOrders) * 100))}%` }} />
              </div>
              <p className="text-xs font-bold text-brand-navy">{d.orders}</p>
              <p className="text-[10px] font-semibold text-brand-muted">{d.day}</p>
            </div>
          ))}
        </div>
      </div>

      {/* today's orders */}
      <div className="card overflow-hidden p-0">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-brand-line bg-brand-mist/60 text-left text-xs uppercase tracking-wider text-brand-muted">
              <th className="px-4 py-3">Reference</th>
              <th className="px-4 py-3">Bundle</th>
              <th className="px-4 py-3">Amount</th>
              <th className="px-4 py-3">Agent</th>
              <th className="px-4 py-3">Payment</th>
              <th className="px-4 py-3">Fulfilment</th>
            </tr>
          </thead>
          <tbody>
            {orders.slice(0, 50).map((o) => (
              <tr key={o.id} className="border-b border-brand-line/70">
                <td className="px-4 py-3 font-semibold">
                  <Link href={`/orders/${o.publicReference}`} className="text-brand-navy hover:text-brand-goldHover">{o.publicReference}</Link>
                </td>
                <td className="px-4 py-3">{o.network} {o.capacityGb}GB</td>
                <td className="px-4 py-3 font-semibold">{formatGHS(o.sellingPriceMinor)}</td>
                <td className="px-4 py-3 text-xs">{resellerName(o.resellerId)}</td>
                <td className="px-4 py-3"><Badge tone={o.paymentStatus === PAYMENT_STATUS.PAYMENT_VERIFIED ? "success" : o.paymentStatus === PAYMENT_STATUS.PAYMENT_FAILED ? "danger" : "warn"}>{o.paymentStatus.replace(/_/g, " ")}</Badge></td>
                <td className="px-4 py-3"><Badge tone={o.supplierStatus === SUPPLIER_STATUS.COMPLETED ? "success" : o.supplierStatus === SUPPLIER_STATUS.SUPPLIER_FAILED ? "danger" : "info"}>{o.supplierStatus.replace(/_/g, " ")}</Badge></td>
              </tr>
            ))}
            {orders.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-brand-muted">No bundle orders on this day.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
