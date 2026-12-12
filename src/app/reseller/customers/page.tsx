export const dynamic = "force-dynamic";

import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { Badge } from "@/components/ui";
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
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[640px]">
        <thead className="border-b border-brand-line bg-brand-cloud">
          <tr>
            <th className="th">Customer</th>
            <th className="th">Orders</th>
            <th className="th">Paid orders</th>
            <th className="th">Lifetime value</th>
            <th className="th">Since</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-brand-line/70">
          {customers.map((c) => (
            <tr key={c.id} className="hover:bg-brand-cloud/60">
              <td className="td font-bold">{maskPhone(c.normalizedPhone)}</td>
              <td className="td">{c.orders.length}</td>
              <td className="td">
                <Badge tone="success">{c.orders.filter((o) => o.paymentStatus === "payment_verified").length}</Badge>
              </td>
              <td className="td font-semibold">
                {formatGHS(c.orders.filter((o) => o.paymentStatus === "payment_verified").reduce((a, o) => a + o.sellingPriceMinor, 0))}
              </td>
              <td className="td text-xs">{new Date(c.createdAt).toLocaleDateString("en-GB")}</td>
            </tr>
          ))}
          {customers.length === 0 ? (
            <tr><td className="td text-brand-muted" colSpan={5}>No customers linked yet — share your agent code.</td></tr>
          ) : null}
        </tbody>
      </table>
      <p className="border-t border-brand-line px-4 py-3 text-xs text-brand-muted">
        Phone numbers are masked for privacy; full numbers are only visible to Super Admin and support flows.
      </p>
    </div>
  );
}
