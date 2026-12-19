import Link from "next/link";
import { db } from "@/lib/db";
import { PaymentPill, SupplierPill, Badge, StatCard } from "@/components/ui";
import { ReconcileButton } from "@/components/admin-actions";
import { DeleteUnverifiedOrderButton, VerifyOrderPaymentButton } from "@/components/admin-payment-actions";
import { formatGHS } from "@/lib/money";
import { maskPhone } from "@/lib/phone";
import { computeOrderMoney, ledgerByOrder } from "@/lib/finance";

export const metadata = { title: "Orders" };

const PAYMENT_FILTERS = ["created", "awaiting_payment", "payment_pending", "payment_verified", "payment_failed", "abandoned"] as const;
const FULFILMENT_FILTERS = ["none", "dispatch_pending", "supplier_processing", "completed", "supplier_failed", "manual_review", "cancelled"] as const;

export default async function AdminOrdersPage({ searchParams }: { searchParams?: Promise<{ payment?: string; fulfilment?: string; store?: string; network?: string; reference?: string; from?: string; to?: string }> }) {
  const params = await searchParams;
  const payment = PAYMENT_FILTERS.includes(params?.payment as typeof PAYMENT_FILTERS[number]) ? params?.payment : undefined;
  const fulfilment = FULFILMENT_FILTERS.includes(params?.fulfilment as typeof FULFILMENT_FILTERS[number]) ? params?.fulfilment : undefined;
  const store = ["main", "reseller"].includes(params?.store ?? "") ? params?.store : undefined;
  const network = ["MTN", "TELECEL", "AIRTELTIGO"].includes(params?.network ?? "") ? params?.network : undefined;
  const reference = params?.reference?.trim().slice(0, 80) || undefined;
  const from = params?.from && /^\d{4}-\d{2}-\d{2}$/.test(params.from) ? new Date(`${params.from}T00:00:00.000Z`) : null;
  const toDate = params?.to && /^\d{4}-\d{2}-\d{2}$/.test(params.to) ? new Date(`${params.to}T00:00:00.000Z`) : null;
  const to = toDate && Number.isFinite(toDate.getTime()) ? new Date(toDate.getTime() + 24 * 60 * 60 * 1000) : null;
  const createdAt = from || to ? { ...(from && Number.isFinite(from.getTime()) ? { gte: from } : {}), ...(to ? { lt: to } : {}) } : undefined;
  const baseWhere = { adminDeletedAt: null };
  const orders = await db.internalOrder.findMany({
    where: { ...baseWhere, ...(payment ? { paymentStatus: payment } : {}), ...(fulfilment ? { supplierStatus: fulfilment } : {}), ...(store ? { resellerId: store === "main" ? null : { not: null } } : {}), ...(network ? { network } : {}), ...(reference ? { publicReference: { contains: reference } } : {}), ...(createdAt ? { createdAt } : {}) },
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
  const [totalOrders, paymentVerified, paymentPending, processing, delivered, failed, attention] = await Promise.all([
    db.internalOrder.count({ where: baseWhere }),
    db.internalOrder.count({ where: { ...baseWhere, paymentStatus: "payment_verified" } }),
    db.internalOrder.count({ where: { ...baseWhere, paymentStatus: { in: ["created", "awaiting_payment", "payment_pending"] } } }),
    db.internalOrder.count({ where: { ...baseWhere, supplierStatus: { in: ["dispatch_pending", "supplier_processing"] } } }),
    db.internalOrder.count({ where: { ...baseWhere, supplierStatus: "completed" } }),
    db.internalOrder.count({ where: { ...baseWhere, OR: [{ paymentStatus: "payment_failed" }, { supplierStatus: "supplier_failed" }] } }),
    db.internalOrder.count({ where: { ...baseWhere, OR: [{ supplierStatus: "manual_review" }, { attempts: { some: { status: { in: ["ambiguous", "duplicate_pending", "submitted"] } } } }] } }),
  ]);
  // InternalOrder carries no reseller relation - resolve store names by id map.
  const resellerRows = await db.reseller.findMany({ select: { id: true, username: true, storeName: true } });
  const resellerById = new Map(resellerRows.map((r) => [r.id, r]));
  const ledger = await ledgerByOrder(orders.map((o) => o.id));
  const heldOrders = orders.filter((o) => o.supplierStatus === "manual_review");

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total orders" value={String(totalOrders)} />
        <StatCard label="Payment verified" value={String(paymentVerified)} accent />
        <StatCard label="Payment pending" value={String(paymentPending)} />
        <StatCard label="Orders processing" value={String(processing)} />
        <StatCard label="Delivered" value={String(delivered)} />
        <StatCard label="Failed" value={String(failed)} />
        <StatCard label="Requiring attention" value={String(attention)} hint="Manual review or unresolved supplier attempt" />
      </div>
      <form className="admin-card flex flex-wrap items-end gap-3 p-3" action="/admin/orders">
        <label className="text-xs text-slate-400">Payment <select name="payment" defaultValue={payment ?? ""} className="input-dark mt-1 !w-auto !py-2"><option value="">All payment states</option>{PAYMENT_FILTERS.map((value) => <option key={value} value={value}>{value.replace(/_/g, " ")}</option>)}</select></label>
        <label className="text-xs text-slate-400">Fulfilment <select name="fulfilment" defaultValue={fulfilment ?? ""} className="input-dark mt-1 !w-auto !py-2"><option value="">All fulfilment states</option>{FULFILMENT_FILTERS.map((value) => <option key={value} value={value}>{value.replace(/_/g, " ")}</option>)}</select></label>
        <label className="text-xs text-slate-400">Store <select name="store" defaultValue={store ?? ""} className="input-dark mt-1 !w-auto !py-2"><option value="">All stores</option><option value="main">Main store</option><option value="reseller">Reseller stores</option></select></label>
        <label className="text-xs text-slate-400">Network <select name="network" defaultValue={network ?? ""} className="input-dark mt-1 !w-auto !py-2"><option value="">All networks</option><option value="MTN">MTN</option><option value="TELECEL">Telecel</option><option value="AIRTELTIGO">AirtelTigo</option></select></label>
        <label className="text-xs text-slate-400">From <input type="date" name="from" defaultValue={params?.from ?? ""} className="input-dark mt-1 !w-auto !py-2" /></label>
        <label className="text-xs text-slate-400">To <input type="date" name="to" defaultValue={params?.to ?? ""} className="input-dark mt-1 !w-auto !py-2" /></label>
        <label className="text-xs text-slate-400">Order reference <input name="reference" defaultValue={reference ?? ""} maxLength={80} placeholder="Search reference" className="input-dark mt-1 !w-48 !py-2" /></label>
        <button className="btn-gold btn-sm">Apply filters</button><Link href="/admin/orders" className="btn-outline-dark btn-sm">Reset</Link><span className="ml-auto text-xs text-slate-500">Latest {orders.length} matching orders</span>
      </form>
      <div className="admin-card border border-amber-300/20 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-sm font-extrabold text-amber-200">Orders on hold</p><p className="mt-1 text-xs text-slate-400">Manual-review orders are kept visible for both direct and reseller storefront sales until an operator releases or reconciles them.</p></div>
          <span className="chip bg-amber-400/10 text-amber-200">{heldOrders.length} held</span>
        </div>
        {heldOrders.length ? <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{heldOrders.slice(0, 12).map((o) => <Link key={o.id} href={`/orders/${o.publicReference}`} className="rounded-xl border border-white/10 bg-white/[0.03] p-3 transition-colors hover:border-amber-300/30"><div className="flex items-center justify-between gap-2"><span className="font-mono text-xs font-bold text-white">{o.publicReference}</span><span className="text-[10px] font-bold uppercase tracking-wider text-amber-200">held</span></div><p className="mt-1 text-xs text-slate-400">{o.network} · {o.capacityGb}GB · {o.resellerId ? "reseller storefront" : "main store"}</p><p className="mt-1 text-[10px] text-slate-500">Updated {new Date(o.updatedAt).toLocaleString("en-GB")}</p></Link>)}</div> : <p className="mt-4 text-xs text-slate-500">No orders are currently held for manual review.</p>}
      </div>
      <div className="admin-card overflow-x-auto">
        <table className="w-full min-w-[900px] 2xl:min-w-[1400px]">
          <thead className="border-b border-white/10 bg-white/5">
            <tr>
              <th className="th">Reference</th>
              <th className="th">Store</th>
              <th className="th">Bundle</th>
              <th className="th">Customer paid</th>
              <th className="th hidden 2xl:table-cell">Cost / Base</th>
              <th className="th hidden 2xl:table-cell">Reseller profit</th>
              <th className="th hidden 2xl:table-cell">Admin profit</th>
              <th className="th">Payment</th>
              <th className="th">Fulfilment</th>
              <th className="th hidden 2xl:table-cell">Routed</th>
              <th className="th hidden 2xl:table-cell">Attempts</th>
              <th className="th">Reconcile</th>
              <th className="th">Payment check</th>
              <th className="th">Cleanup</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {orders.map((o) => {
              const unresolved = o.attempts.some((a) => ["ambiguous", "duplicate_pending", "submitted"].includes(a.status));
              const canRetryDispatch = o.paymentStatus === "payment_verified" && o.supplierStatus === "dispatch_pending";
              const staleUnpaid = ["created", "awaiting_payment"].includes(o.paymentStatus) && Date.now() - o.createdAt.getTime() >= 24 * 60 * 60 * 1000;
              const safePaymentState = ["payment_failed", "abandoned"].includes(o.paymentStatus) || staleUnpaid;
              const safeSupplierState = ["none", "cancelled", "supplier_failed"].includes(o.supplierStatus);
              const safeAttempts = o.attempts.every((attempt) => ["failed", "cancelled"].includes(attempt.status));
              const safePaymentIntents = o.intents.every((intent) => ["payment_failed", "abandoned"].includes(intent.status));
              const canDelete = safePaymentState && safeSupplierState && safeAttempts && safePaymentIntents;
              const latestIntent = o.intents[0];
              const money = computeOrderMoney(o, ledger.get(o.id) ?? []);
              const oReseller = o.resellerId ? resellerById.get(o.resellerId) : null;
              // Expected values from the sale-time snapshots when the ledger
              // has not caught up yet - never show a fake zero.
              const resellerExpected = o.resellerId && o.basePriceMinor != null ? o.sellingPriceMinor - o.basePriceMinor : null;
              const adminExpected =
                o.costPriceMinor != null
                  ? (o.resellerId && o.basePriceMinor != null ? o.basePriceMinor : o.sellingPriceMinor) - o.costPriceMinor
                  : null;
              const resellerProfit = money.verified && (money.resellerProfitMinor > 0 || !o.resellerId)
                ? money.resellerProfitMinor
                : (money.resellerProfitMinor > 0 ? money.resellerProfitMinor : resellerExpected);
              const adminProfit = money.verified ? money.adminProfitMinor : adminExpected;
              return (
                <tr key={o.id} className="hover:bg-white/5 align-top">
                  <td className="td">
                    <Link href={`/orders/${o.publicReference}`} className="font-bold text-white hover:text-brand-goldHover">{o.publicReference}</Link>
                    <p className="text-[11px] text-slate-400">{new Date(o.createdAt).toLocaleString("en-GB")}</p>
                  </td>
                  <td className="td">
                    {oReseller ? (
                      <>
                        <p className="font-semibold">{oReseller.storeName ?? `@${oReseller.username}`}</p>
                        <p className="text-[11px] text-slate-400">agent store</p>
                      </>
                    ) : (
                      <>
                        <p className="font-semibold">DataGHmart</p>
                        <p className="text-[11px] text-slate-400">main store</p>
                      </>
                    )}
                  </td>
                  <td className="td whitespace-nowrap">{o.network} {o.capacityGb}GB</td>
                  <td className="td font-semibold">{formatGHS(o.sellingPriceMinor)}</td>
                  <td className="td hidden text-xs 2xl:table-cell">
                    <p>Cost: {o.costPriceMinor != null ? formatGHS(o.costPriceMinor) : "—"}</p>
                    <p>Base: {o.basePriceMinor != null ? formatGHS(o.basePriceMinor) : "—"}</p>
                  </td>
                  <td className="td hidden text-xs font-semibold 2xl:table-cell">
                    {o.resellerId
                      ? resellerProfit != null
                        ? `${formatGHS(resellerProfit)}${money.verified ? "" : " (expected)"}`
                        : "—"
                      : "— (direct sale)"}
                  </td>
                  <td className="td hidden text-xs font-bold text-brand-goldLight 2xl:table-cell">
                    {adminProfit != null ? `${formatGHS(adminProfit)}${money.verified ? "" : " (expected)"}` : "—"}
                  </td>
                  <td className="td">
                    <PaymentPill status={o.paymentStatus} />
                    {latestIntent ? <p className="mt-1 font-mono text-[10px] text-slate-400">{latestIntent.providerReference}</p> : null}
                  </td>
                  <td className="td"><SupplierPill status={o.supplierStatus} /></td>
                  <td className="td hidden text-xs 2xl:table-cell">
                    <p>Home: {o.homeSupplier?.displayName ?? "—"}</p>
                    <p>Actual: {o.actualSupplier?.displayName ?? "—"}</p>
                  </td>
                  <td className="td hidden 2xl:table-cell">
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
                  <td className="td"><ReconcileButton orderId={o.id} disabled={!unresolved && !canRetryDispatch} label={canRetryDispatch ? "Retry dispatch" : undefined} /></td>
                  <td className="td"><VerifyOrderPaymentButton provider={latestIntent?.provider} providerReference={latestIntent?.providerReference} disabled={!latestIntent || o.paymentStatus === "payment_verified"} /></td>
                    <td className="td"><DeleteUnverifiedOrderButton orderId={o.id} disabled={!canDelete} reason="Only failed/abandoned or 24-hour-old unpaid orders with no active payment or fulfilment attempt can be removed." /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-400">
        Cost / Base are the prices snapshotted at checkout (upstream cost and the admin&apos;s main-store price). Reseller profit is the agent&apos;s markup
        over the base price; admin profit is the sale minus cost, gateway fees and reseller profit — recorded amounts once payment verifies, snapshot-based
        expectations before that. Payment verification checks the actual provider and amount before fulfilment; reconciliation replays the original supplier
        attempt with the same idempotency key.
      </p>
    </div>
  );
}
