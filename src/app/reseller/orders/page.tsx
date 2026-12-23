import Link from "next/link";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { PaymentPill, SupplierPill } from "@/components/ui";
import { formatGHS } from "@/lib/money";
import { maskPhone } from "@/lib/phone";
import { syncStoreTransactionsForReseller } from "@/lib/store-transactions";
import { ResellerOrdersRefresh } from "@/components/reseller-orders-refresh";

export const metadata = { title: "My Orders" };
export const dynamic = "force-dynamic";

export default async function ResellerOrdersPage({ searchParams }: { searchParams?: Promise<{ view?: string }> }) {
  const user = await getSessionUser();
  if (!user) return null;
  const reseller = await db.reseller.findUnique({ where: { userId: user?.id ?? "" } });
  if (!reseller) return null;

  // Live money check: confirm this agent's pending store-handoff payments
  // against the store's authenticated transaction feed before listing orders.
  await syncStoreTransactionsForReseller(reseller.id).catch(() => null);

  const historyView = (await searchParams)?.view === "history";
  const orders = await db.internalOrder.findMany({
    where: { resellerId: reseller.id, ...(!historyView ? { paymentStatus: { in: ["payment_verified", "refund_pending", "refunded", "chargeback"] } } : {}) },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { customer: { select: { normalizedPhone: true, name: true } } },
  });
  const [ledgerRows, verifiedSales, allOrderCount] = await Promise.all([
    db.resellerEarningsLedger.findMany({ where: { resellerId: reseller.id, orderId: { in: orders.map((o) => o.id) } }, select: { orderId: true, creditMinor: true, debitMinor: true } }),
    db.internalOrder.aggregate({ where: { resellerId: reseller.id, paymentStatus: "payment_verified" }, _sum: { sellingPriceMinor: true } }),
    db.internalOrder.count({ where: { resellerId: reseller.id } }),
  ]);
  const creditByOrder = new Map<string, number>();
  for (const row of ledgerRows) if (row.orderId) creditByOrder.set(row.orderId, (creditByOrder.get(row.orderId) ?? 0) + row.creditMinor - row.debitMinor);
  const totalSalesMinor = verifiedSales._sum.sellingPriceMinor ?? 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand-goldLight">Sales activity</p>
          <h1 className="mt-1 text-2xl font-black tracking-tight text-white">My Orders</h1>
          <p className="mt-1 text-sm text-slate-400">Payment verification and delivery status for your customers.</p>
        </div>
        <ResellerOrdersRefresh />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex gap-2"><Link href="/reseller/orders" className={`btn-sm ${!historyView ? "btn-gold" : "btn-outline-dark"}`}>Verified orders</Link><Link href="/reseller/orders?view=history" className={`btn-sm ${historyView ? "btn-gold" : "btn-outline-dark"}`}>Payment history</Link></div><span className="text-xs text-slate-400">{historyView ? `${allOrderCount} lifetime orders` : `${orders.length} verified records shown`}</span></div>
      <div className="admin-card overflow-hidden">
        <div className="divide-y divide-white/10 lg:hidden">
          {orders.map((o) => {
            const profit = o.paymentStatus === "payment_verified" ? creditByOrder.get(o.id) ?? null : null;
            return <article key={o.id} className="min-w-0 space-y-3 p-4">
              <div className="flex min-w-0 items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link href={`/orders/${o.publicReference}`} className="break-all text-sm font-extrabold text-brand-goldLight hover:underline">{o.publicReference}</Link>
                  <p className="mt-1 text-xs text-slate-400">{new Date(o.createdAt).toLocaleString("en-GB")}</p>
                </div>
                <span className="shrink-0 rounded-lg bg-white/5 px-2.5 py-1 text-xs font-bold text-white">{o.network} {o.capacityGb}GB</span>
              </div>
              <div className="min-w-0 border-t border-white/10 pt-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Customer</p>
                <p className="mt-0.5 break-words text-sm font-semibold text-white">{o.customer.name || o.customer.normalizedPhone}</p>
                {o.customer.name ? <p className="mt-0.5 break-all text-xs text-slate-400">{o.customer.normalizedPhone}</p> : null}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-white/[0.035] p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Sale price</p><p className="mt-1 text-sm font-extrabold text-white">{formatGHS(o.sellingPriceMinor)}</p></div>
                <div className="rounded-xl bg-white/[0.035] p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Your profit</p><p className="mt-1 text-sm font-extrabold text-brand-goldLight">{profit != null ? formatGHS(profit) : "—"}</p></div>
              </div>
              <div className="flex min-w-0 flex-wrap gap-2 border-t border-white/10 pt-3">
                <PaymentPill status={o.paymentStatus} dark />
                <SupplierPill status={o.supplierStatus} dark />
              </div>
            </article>;
          })}
          {orders.length === 0 ? <p className="p-5 text-sm text-slate-400">No orders yet.</p> : null}
        </div>
        <div className="hidden overflow-x-auto lg:block">
        <table className="w-full min-w-[860px]">
          <thead className="border-b border-white/10 bg-white/5">
            <tr>
              <th className="th">Reference</th>
              <th className="th">Bundle</th>
              <th className="th">Customer</th>
              <th className="th">Sale price</th>
              <th className="th">Your profit</th>
              <th className="th">Payment</th>
              <th className="th">Fulfilment</th>
              <th className="th">Placed</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {orders.map((o) => {
              const profit = o.paymentStatus === "payment_verified" ? creditByOrder.get(o.id) ?? null : null;
              return (
                <tr key={o.id} className="hover:bg-white/5">
                  <td className="td font-bold"><Link href={`/orders/${o.publicReference}`} className="hover:text-brand-goldHover">{o.publicReference}</Link></td>
                  <td className="td whitespace-nowrap">{o.network} {o.capacityGb}GB</td>
                  <td className="td">{o.customer.name ? <><span className="block">{o.customer.name}</span><span className="text-xs text-slate-400">{o.customer.normalizedPhone}</span></> : o.customer.normalizedPhone}</td>
                  <td className="td font-semibold">{formatGHS(o.sellingPriceMinor)}</td>
                  <td className="td font-bold text-brand-goldHover">
                    {profit != null ? (
                      <>
                        {formatGHS(profit)}
                      </>
                    ) : (
                      <span className="text-slate-400">—</span>
                    )}
                  </td>
                  <td className="td"><PaymentPill status={o.paymentStatus} /></td>
                  <td className="td"><SupplierPill status={o.supplierStatus} /></td>
                  <td className="td text-xs">{new Date(o.createdAt).toLocaleString("en-GB")}</td>
                </tr>
              );
            })}
            {orders.length === 0 ? (
              <tr><td className="td text-slate-400" colSpan={8}>No orders yet.</td></tr>
            ) : null}
          </tbody>
        </table>
        </div>
      </div>
      <p className="text-xs text-slate-400">
        Profit is the net amount recorded in your order ledger after payment verification (base-priced referral sales earn the configured
        {(reseller.commissionBp / 100).toFixed(1)}% commission). Verified sales so far: {formatGHS(totalSalesMinor)}.
      </p>
    </div>
  );
}
