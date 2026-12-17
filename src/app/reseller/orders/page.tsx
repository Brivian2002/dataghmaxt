import Link from "next/link";
import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { PaymentPill, SupplierPill } from "@/components/ui";
import { formatGHS } from "@/lib/money";
import { maskPhone } from "@/lib/phone";
import { syncStoreTransactionsForReseller } from "@/lib/store-transactions";

export const metadata = { title: "My Orders" };
export const dynamic = "force-dynamic";

export default async function ResellerOrdersPage() {
  const user = await getSessionUser();
  if (!user) return null;
  const reseller = await db.reseller.findUnique({ where: { userId: user?.id ?? "" } });
  if (!reseller) return null;

  // Live money check: confirm this agent's pending store-handoff payments
  // against the store's authenticated transaction feed before listing orders.
  await syncStoreTransactionsForReseller(reseller.id).catch(() => null);

  const orders = await db.internalOrder.findMany({
    where: { resellerId: reseller.id },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { customer: { select: { normalizedPhone: true } } },
  });

  return (
    <div className="admin-card overflow-x-auto">
      <table className="w-full min-w-[720px]">
        <thead className="border-b border-white/10 bg-white/5">
          <tr>
            <th className="th">Reference</th>
            <th className="th">Bundle</th>
            <th className="th">Customer</th>
            <th className="th">Amount</th>
            <th className="th">Payment</th>
            <th className="th">Fulfilment</th>
            <th className="th">Placed</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/10">
          {orders.map((o) => (
            <tr key={o.id} className="hover:bg-white/5">
              <td className="td font-bold"><Link href={`/orders/${o.publicReference}`} className="hover:text-brand-goldHover">{o.publicReference}</Link></td>
              <td className="td whitespace-nowrap">{o.network} {o.capacityGb}GB</td>
              <td className="td">{maskPhone(o.customer.normalizedPhone)}</td>
              <td className="td font-semibold">{formatGHS(o.sellingPriceMinor)}</td>
              <td className="td"><PaymentPill status={o.paymentStatus} /></td>
              <td className="td"><SupplierPill status={o.supplierStatus} /></td>
              <td className="td text-xs">{new Date(o.createdAt).toLocaleString("en-GB")}</td>
            </tr>
          ))}
          {orders.length === 0 ? (
            <tr><td className="td text-slate-400" colSpan={7}>No orders yet.</td></tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}
