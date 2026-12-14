import Link from "next/link";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { StatCard, PaymentPill, SupplierPill } from "@/components/ui";
import { formatGHS } from "@/lib/money";
import { maskPhone } from "@/lib/phone";
import { StoreLinkCard } from "@/components/store-link-card";

export default async function ResellerOverview() {
  const user = await getSessionUser();
  if (!user) return null;
  const reseller = await db.reseller.findUnique({ where: { userId: user!.id } });
  if (!reseller) return null;

  const [customers, orders, earningsAgg] = await Promise.all([
    db.customer.count({ where: { resellerId: reseller.id } }),
    db.internalOrder.findMany({
      where: { resellerId: reseller.id },
      orderBy: { createdAt: "desc" },
      include: { customer: { select: { normalizedPhone: true } } },
    }),
    db.resellerEarningsLedger.aggregate({ where: { resellerId: reseller.id }, _sum: { creditMinor: true } }),
  ]);
  const completed = orders.filter((o) => o.supplierStatus === "completed");
  const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const monthGross = completed.filter((o) => o.createdAt >= monthStart).reduce((a, o) => a + o.sellingPriceMinor, 0);

  return (
    <div className="space-y-8">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="My customers" value={String(customers)} hint="Linked by agent code" />
        <StatCard label="Orders" value={String(orders.length)} hint={`${completed.length} completed`} />
        <StatCard label="Sales this month" value={formatGHS(monthGross)} accent />
        <StatCard label="Total earnings" value={formatGHS(earningsAgg._sum.creditMinor ?? 0)} hint="Platform-calculated commission" />
      </div>

      <StoreLinkCard username={reseller.username} storeName={reseller.storeName ?? `@${reseller.username}`} code={reseller.code} />

      <div className="card border-l-4 border-l-brand-gold p-5">
        <p className="font-bold text-brand-navy">Grow your base</p>
        <p className="mt-1 text-sm text-brand-muted">
          Share your storefront link above or your agent code <span className="chip bg-brand-gold/15 font-bold text-brand-goldHover">{reseller.code}</span>{" "}
          — customers who buy with either are linked to you automatically, and you earn{" "}
          <span className="font-bold">{(reseller.commissionBp / 100).toFixed(1)}%</span> on every completed order.
          Earnings are calculated by the platform, never copied from supplier wallets.
        </p>
      </div>

      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-brand-navy">Recent orders</h2>
          <Link href="/reseller/orders" className="text-sm font-bold text-brand-goldHover hover:underline">All orders →</Link>
        </div>
        <div className="card mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead className="border-b border-brand-line bg-brand-cloud">
              <tr>
                <th className="th">Reference</th>
                <th className="th">Bundle</th>
                <th className="th">Customer</th>
                <th className="th">Amount</th>
                <th className="th">Payment</th>
                <th className="th">Fulfilment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-line/70">
              {orders.slice(0, 8).map((o) => (
                <tr key={o.id} className="hover:bg-brand-cloud/60">
                  <td className="td font-bold"><Link href={`/orders/${o.publicReference}`} className="hover:text-brand-goldHover">{o.publicReference}</Link></td>
                  <td className="td whitespace-nowrap">{o.network} {o.capacityGb}GB</td>
                  <td className="td">{maskPhone(o.customer.normalizedPhone)}</td>
                  <td className="td font-semibold">{formatGHS(o.sellingPriceMinor)}</td>
                  <td className="td"><PaymentPill status={o.paymentStatus} /></td>
                  <td className="td"><SupplierPill status={o.supplierStatus} /></td>
                </tr>
              ))}
              {orders.length === 0 ? (
                <tr><td className="td text-brand-muted" colSpan={6}>No orders yet — share your agent code to get started.</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
