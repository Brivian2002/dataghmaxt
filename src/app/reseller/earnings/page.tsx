import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { StatCard, Badge } from "@/components/ui";
import { formatGHS } from "@/lib/money";
import { resellerAvailableBalanceMinor } from "@/lib/profit";
import { syncStoreTransactionsForReseller } from "@/lib/store-transactions";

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

  const entries = await db.resellerEarningsLedger.findMany({
    where: { resellerId: reseller.id },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const [orderEarnings, verifiedOrders] = await Promise.all([
    db.resellerEarningsLedger.findMany({ where: { resellerId: reseller.id, orderId: { not: null } }, select: { orderId: true, creditMinor: true, debitMinor: true, status: true } }),
    db.internalOrder.findMany({ where: { resellerId: reseller.id, paymentStatus: { in: ["payment_verified", "refunded", "chargeback"] } }, select: { id: true, paymentStatus: true, sellingPriceMinor: true, basePriceMinor: true } }),
  ]);
  const orderIds = entries.map((entry) => entry.orderId).filter((id): id is string => Boolean(id));
  const orders = await db.internalOrder.findMany({ where: { id: { in: orderIds } }, select: { id: true, sellingPriceMinor: true, basePriceMinor: true, paymentStatus: true } });
  const orderById = new Map(orders.map((order) => [order.id, order]));
  const verifiedIds = new Set(verifiedOrders.map((order) => order.id));
  const verifiedLedger = orderEarnings.filter((row) => row.orderId && verifiedIds.has(row.orderId));
  const total = verifiedLedger.reduce((sum, row) => sum + row.creditMinor - row.debitMinor, 0);
  const available = await resellerAvailableBalanceMinor(reseller.id);
  const pending = verifiedLedger.filter((e) => e.status === "pending").reduce((a, e) => a + e.creditMinor - e.debitMinor, 0);

  return (
    <div className="space-y-8">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Verified order earnings" value={formatGHS(total)} accent hint="Net of recorded order reversals" />
        <StatCard label="Available" value={formatGHS(available)} hint="From completed orders" />
        <StatCard label="Pending" value={formatGHS(pending)} hint="Awaiting delivery confirmation" />
      </div>

      <div className="admin-card overflow-x-auto">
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
            {entries.map((e) => (
              <tr key={e.id} className="hover:bg-white/5">
                <td className="td text-xs">{new Date(e.createdAt).toLocaleString("en-GB")}</td>
                <td className="td text-xs">{e.orderId ? (() => { const order = orderById.get(e.orderId); return order ? `${formatGHS(order.sellingPriceMinor)} / ${order.basePriceMinor == null ? "base unknown" : formatGHS(order.basePriceMinor)}` : "—"; })() : "—"}</td>
                <td className="td text-xs">{e.orderId && orderById.get(e.orderId)?.paymentStatus && ["payment_verified", "refunded", "chargeback"].includes(orderById.get(e.orderId)!.paymentStatus) ? formatGHS(e.creditMinor - e.debitMinor) : "Unverified"}</td>
                <td className="td font-bold text-brand-goldHover">{formatGHS(e.creditMinor - e.debitMinor)}</td>
                <td className="td"><Badge tone={e.status === "available" ? "success" : "warn"}>{e.status}</Badge></td>
                <td className="td text-xs">{e.reference ?? "—"}</td>
              </tr>
            ))}
            {entries.length === 0 ? (
              <tr><td className="td text-slate-400" colSpan={6}>No earnings recorded yet — they appear when your customers' orders complete.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-slate-400">
        Profit totals use verified order-linked ledger credits net of reversals. Sale and base figures use the immutable checkout snapshot; missing snapshot values remain unknown, never replaced with today&apos;s catalogue price. The configured referral rate is {(reseller.commissionBp / 100).toFixed(1)}%.
      </p>
    </div>
  );
}
