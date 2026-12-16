import Link from "next/link";
import { db } from "@/lib/db";
import { PaymentPill, SupplierPill, Badge } from "@/components/ui";
import { ReconcileButton } from "@/components/admin-actions";
import { DeleteUnverifiedOrderButton, VerifyOrderPaymentButton } from "@/components/admin-payment-actions";
import { formatGHS } from "@/lib/money";
import { maskPhone } from "@/lib/phone";

export const metadata = { title: "Orders" };

export default async function AdminOrdersPage() {
  const orders = await db.internalOrder.findMany({
    where: { adminDeletedAt: null },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      customer: { select: { normalizedPhone: true } },
      homeSupplier: { select: { displayName: true } },
      actualSupplier: { select: { displayName: true } },
      attempts: { orderBy: { submittedAt: "desc" } },
      intents: { orderBy: { createdAt: "desc" }, select: { provider: true, providerReference: true, status: true } },
    },
  });

  return (
    <div className="space-y-5">
      <div className="admin-card overflow-x-auto">
        <table className="w-full min-w-[900px]">
          <thead className="border-b border-white/10 bg-white/5">
            <tr>
              <th className="th">Reference</th>
              <th className="th">Bundle</th>
              <th className="th">Recipient</th>
              <th className="th">Amount</th>
              <th className="th">Payment</th>
              <th className="th">Fulfilment</th>
              <th className="th">Routed</th>
              <th className="th">Attempts</th>
              <th className="th">Reconcile</th>
              <th className="th">Payment check</th>
              <th className="th">Cleanup</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {orders.map((o) => {
              const unresolved = o.attempts.some((a) => ["ambiguous", "duplicate_pending", "submitted"].includes(a.status));
              const staleUnpaid = ["created", "awaiting_payment"].includes(o.paymentStatus) && Date.now() - o.createdAt.getTime() >= 24 * 60 * 60 * 1000;
              const safePaymentState = ["payment_failed", "abandoned"].includes(o.paymentStatus) || staleUnpaid;
              const safeSupplierState = ["none", "cancelled", "supplier_failed"].includes(o.supplierStatus);
              const safeAttempts = o.attempts.every((attempt) => ["failed", "cancelled"].includes(attempt.status));
              const safePaymentIntents = o.intents.every((intent) => ["payment_failed", "abandoned"].includes(intent.status));
              const canDelete = safePaymentState && safeSupplierState && safeAttempts && safePaymentIntents;
              const latestIntent = o.intents[0];
              return (
                <tr key={o.id} className="hover:bg-white/5 align-top">
                  <td className="td">
                    <Link href={`/orders/${o.publicReference}`} className="font-bold text-white hover:text-brand-goldHover">{o.publicReference}</Link>
                    <p className="text-[11px] text-slate-400">{new Date(o.createdAt).toLocaleString("en-GB")}</p>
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
                      <span className="text-xs text-slate-400">none</span>
                    ) : (
                      <div className="space-y-1">
                        {o.attempts.slice(0, 2).map((a) => (
                          <p key={a.id} className="text-[11px] leading-snug">
                            <Badge tone={a.status === "accepted" || a.status === "reconciled" ? "success" : a.status === "failed" ? "danger" : "warn"}>{a.status}</Badge>
                            <span className="ml-1 text-slate-400">{a.responseCode ?? ""} · key {a.idempotencyKey.slice(0, 8)}…</span>
                          </p>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="td"><ReconcileButton orderId={o.id} disabled={!unresolved} /></td>
                  <td className="td"><VerifyOrderPaymentButton provider={latestIntent?.provider} providerReference={latestIntent?.providerReference} disabled={!latestIntent || o.paymentStatus === "payment_verified"} /></td>
                    <td className="td"><DeleteUnverifiedOrderButton orderId={o.id} disabled={!canDelete} reason="Only failed/abandoned or 24-hour-old unpaid orders with no active payment or fulfilment attempt can be removed." /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-400">
        Payment verification checks the actual provider and amount before fulfilment. Cleanup hides only failed/abandoned or stale unpaid orders with no live payment intent or active fulfilment attempt; it never erases payment records and blocks verified orders. Reconciliation replays the original supplier attempt with the same idempotency key.
      </p>
    </div>
  );
}
