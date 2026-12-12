export const dynamic = "force-dynamic";

import { db } from "@/lib/db";
import { PaymentPill, Badge } from "@/components/ui";
import { formatGHS } from "@/lib/money";
import { maskPhone } from "@/lib/phone";

export const metadata = { title: "Transactions" };

export default async function AdminPaymentsPage() {
  const intents = await db.paymentIntent.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { order: { select: { publicReference: true, recipient: true, sku: true } }, _count: { select: { events: true } } },
  });

  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[820px]">
        <thead className="border-b border-brand-line bg-brand-cloud">
          <tr>
            <th className="th">Provider reference</th>
            <th className="th">Order</th>
            <th className="th">Recipient</th>
            <th className="th">Amount</th>
            <th className="th">Provider</th>
            <th className="th">Status</th>
            <th className="th">Verified</th>
            <th className="th">Events</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-brand-line/70">
          {intents.map((p) => (
            <tr key={p.id} className="hover:bg-brand-cloud/60">
              <td className="td font-mono text-xs">{p.providerReference}</td>
              <td className="td font-semibold">{p.order.publicReference}</td>
              <td className="td">{maskPhone(p.order.recipient)}</td>
              <td className="td font-semibold">{formatGHS(p.amountMinor)}</td>
              <td className="td"><Badge tone={p.provider === "paystack" ? "success" : "muted"}>{p.provider}</Badge></td>
              <td className="td"><PaymentPill status={p.status} /></td>
              <td className="td text-xs">{p.verifiedAt ? new Date(p.verifiedAt).toLocaleString("en-GB") : "—"}</td>
              <td className="td">{p._count.events}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-brand-line px-4 py-3 text-xs text-brand-muted">
        Verification is server-side only (amount, currency and reference re-checked) — browser redirects are never trusted
        as proof of payment.
      </p>
    </div>
  );
}
