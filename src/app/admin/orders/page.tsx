export const dynamic = "force-dynamic";

import Link from "next/link";
import { db } from "@/lib/db";
import { PaymentPill, SupplierPill, Badge } from "@/components/ui";
import { ReconcileButton } from "@/components/admin-actions";
import { formatGHS } from "@/lib/money";
import { maskPhone } from "@/lib/phone";

export const metadata = { title: "Orders" };

export default async function AdminOrdersPage() {
  const orders = await db.internalOrder.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      customer: { select: { normalizedPhone: true } },
      homeSupplier: { select: { displayName: true } },
      actualSupplier: { select: { displayName: true } },
      attempts: { orderBy: { submittedAt: "desc" } },
    },
  });

  return (
    <div className="space-y-5">
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[900px]">
          <thead className="border-b border-brand-line bg-brand-cloud">
            <tr>
              <th className="th">Reference</th>
              <th className="th">Bundle</th>
              <th className="th">Recipient</th>
              <th className="th">Amount</th>
              <th className="th">Payment</th>
              <th className="th">Fulfilment</th>
              <th className="th">Routed</th>
              <th className="th">Attempts</th>
              <th className="th">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-line/70">
            {orders.map((o) => {
              const unresolved = o.attempts.some((a) => ["ambiguous", "duplicate_pending", "submitted"].includes(a.status));
              return (
                <tr key={o.id} className="hover:bg-brand-cloud/60 align-top">
                  <td className="td">
                    <Link href={`/orders/${o.publicReference}`} className="font-bold text-brand-navy hover:text-brand-goldHover">{o.publicReference}</Link>
                    <p className="text-[11px] text-brand-muted">{new Date(o.createdAt).toLocaleString("en-GB")}</p>
                  </td>
                  <td className="td whitespace-nowrap">{o.network} {o.capacityGb}GB</td>
                  <td className="td">{maskPhone(o.customer.normalizedPhone)}</td>
                  <td className="td font-semibold">{formatGHS(o.sellingPriceMinor)}</td>
                  <td className="td"><PaymentPill status={o.paymentStatus} /></td>
                  <td className="td"><SupplierPill status={o.supplierStatus} /></td>
                  <td className="td text-xs">
                    <p>Home: {o.homeSupplier?.displayName ?? "—"}</p>
                    <p>Actual: {o.actualSupplier?.displayName ?? "—"}</p>
                  </td>
                  <td className="td">
                    {o.attempts.length === 0 ? (
                      <span className="text-xs text-brand-muted">none</span>
                    ) : (
                      <div className="space-y-1">
                        {o.attempts.slice(0, 2).map((a) => (
                          <p key={a.id} className="text-[11px] leading-snug">
                            <Badge tone={a.status === "accepted" || a.status === "reconciled" ? "success" : a.status === "failed" ? "danger" : "warn"}>{a.status}</Badge>
                            <span className="ml-1 text-brand-muted">{a.responseCode ?? ""} · key {a.idempotencyKey.slice(0, 8)}…</span>
                          </p>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="td"><ReconcileButton orderId={o.id} disabled={!unresolved} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-brand-muted">
        Reconciliation replays the ORIGINAL supplier attempt with the same idempotency key — an alternative store is only
        tried after a confirmed rejection (section 5.4).
      </p>
    </div>
  );
}
