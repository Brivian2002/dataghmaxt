import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { BadgeDark } from "@/components/ui";
import { formatGHS } from "@/lib/money";
import { maskPhone } from "@/lib/phone";

export const metadata = { title: "My Customers" };

export default async function ResellerCustomersPage() {
  const user = await getSessionUser();
  if (!user) return null;
  const reseller = await db.reseller.findUnique({ where: { userId: user?.id ?? "" } });
  if (!reseller) return null;

  const customers = await db.customer.findMany({
    where: { resellerId: reseller.id },
    orderBy: { createdAt: "desc" },
    include: { orders: { select: { sellingPriceMinor: true, paymentStatus: true } } },
  });

  return (
      <div className="space-y-4">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div><p className="section-eyebrow">Customer activity</p><h1 className="admin-head mt-1">Customers</h1><p className="admin-sub mt-1">Order history and lifetime value for customers linked to your store.</p></div>
          <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-300">{customers.length} customers</span>
        </header>
        <section className="admin-card divide-y divide-white/10 overflow-hidden lg:hidden" aria-label="Customer list">
          {customers.map((c) => {
            const paidOrders = c.orders.filter((o) => o.paymentStatus === "payment_verified");
            const lifetimeValue = paidOrders.reduce((a, o) => a + o.sellingPriceMinor, 0);
            return <article key={c.id} className="min-w-0 space-y-3 p-4">
              <div className="flex min-w-0 items-start justify-between gap-3"><div className="min-w-0"><p className="break-all text-base font-extrabold text-white">{maskPhone(c.normalizedPhone)}</p><p className="mt-1 text-xs text-slate-400">Customer since {new Date(c.createdAt).toLocaleDateString("en-GB")}</p></div><BadgeDark tone="success">{paidOrders.length} paid</BadgeDark></div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-white/[0.035] p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Orders</p><p className="mt-1 text-lg font-extrabold text-white">{c.orders.length}</p></div>
                <div className="rounded-xl bg-white/[0.035] p-3"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Lifetime value</p><p className="mt-1 break-words text-base font-extrabold text-brand-goldLight">{formatGHS(lifetimeValue)}</p></div>
              </div>
            </article>;
          })}
          {customers.length === 0 ? <p className="p-5 text-sm text-slate-400">No customers linked yet — share your agent code.</p> : null}
        </section>
        <div className="admin-card hidden overflow-x-auto lg:block">
      <table className="w-full min-w-[640px]">
        <thead className="border-b border-white/10 bg-white/5">
          <tr>
            <th className="th">Customer</th>
            <th className="th">Orders</th>
            <th className="th">Paid orders</th>
            <th className="th">Lifetime value</th>
            <th className="th">Since</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/10">
          {customers.map((c) => (
            <tr key={c.id} className="hover:bg-white/5">
              <td className="td font-bold">{maskPhone(c.normalizedPhone)}</td>
              <td className="td">{c.orders.length}</td>
              <td className="td">
              <BadgeDark tone="success">{c.orders.filter((o) => o.paymentStatus === "payment_verified").length}</BadgeDark>
              </td>
              <td className="td font-semibold">
                {formatGHS(c.orders.filter((o) => o.paymentStatus === "payment_verified").reduce((a, o) => a + o.sellingPriceMinor, 0))}
              </td>
              <td className="td text-xs">{new Date(c.createdAt).toLocaleDateString("en-GB")}</td>
            </tr>
          ))}
          {customers.length === 0 ? (
            <tr><td className="td text-slate-400" colSpan={5}>No customers linked yet — share your agent code.</td></tr>
          ) : null}
        </tbody>
        </table>
        </div>
        <p className="rounded-xl border border-white/10 bg-white/[0.025] px-4 py-3 text-xs text-slate-400">Phone numbers are masked for privacy; full numbers are only visible to Super Admin and support flows.</p>
      </div>
  );
}
