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

function Detail({ label, value, emphasis = false }: { label: string; value: string; emphasis?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">{label}</p>
      <p className={`mt-1 break-words text-sm ${emphasis ? "font-bold text-white" : "font-medium text-slate-200"}`}>{value}</p>
    </div>
  );
}

export default async function AdminOrdersPage({ searchParams }: { searchParams?: Promise<{ payment?: string; fulfilment?: string; store?: string; network?: string; reference?: string; from?: string; to?: string; view?: string }> }) {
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
  const historyView = params?.view === "history";
  const allWhere = { adminDeletedAt: null };
  const baseWhere = { ...allWhere, ...(!historyView ? { paymentStatus: { in: ["payment_verified", "refund_pending", "refunded", "chargeback"] } } : {}) };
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
    db.internalOrder.count({ where: allWhere }),
    db.internalOrder.count({ where: { ...allWhere, paymentStatus: "payment_verified" } }),
    db.internalOrder.count({ where: { ...allWhere, paymentStatus: { in: ["created", "awaiting_payment", "payment_pending"] } } }),
    db.internalOrder.count({ where: { ...allWhere, paymentStatus: "payment_verified", supplierStatus: { in: ["dispatch_pending", "supplier_processing"] } } }),
    db.internalOrder.count({ where: { ...allWhere, paymentStatus: "payment_verified", supplierStatus: "completed" } }),
    db.internalOrder.count({ where: { ...allWhere, OR: [{ paymentStatus: "payment_failed" }, { supplierStatus: "supplier_failed" }] } }),
    db.internalOrder.count({
      where: {
        ...allWhere,
        OR: [
          { supplierStatus: "manual_review" },
          { attempts: { some: { status: { in: ["ambiguous", "duplicate_pending", "submitted"] } } } },
        ],
      },
    }),
  ]);
  // InternalOrder carries no reseller relation - resolve store names by id map.
  const resellerRows = await db.reseller.findMany({ select: { id: true, username: true, storeName: true } });
  const resellerById = new Map(resellerRows.map((r) => [r.id, r]));
  const ledger = await ledgerByOrder(orders.map((o) => o.id));
  const heldOrders = orders.filter((o) => o.supplierStatus === "manual_review");

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 border-b border-white/10 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-goldLight">Commerce operations</p>
          <h1 className="mt-2 text-2xl font-black tracking-tight text-white sm:text-3xl">Orders</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">Review payment and delivery progress, inspect margins, and resolve exceptions from one clear workspace.</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 text-sm text-slate-300">
          <span className="font-bold text-white">{orders.length}</span> latest matching orders <span className="mx-1 text-slate-600">·</span> up to 100 shown
        </div>
      </header>

      <section aria-label="Order overview" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="All orders" value={String(totalOrders)} />
        <StatCard label="Payment verified" value={String(paymentVerified)} accent />
        <StatCard label="Payment pending" value={String(paymentPending)} />
        <StatCard label="In progress" value={String(processing)} />
        <StatCard label="Delivered" value={String(delivered)} />
        <StatCard label="Failed" value={String(failed)} />
        <StatCard label="Needs attention" value={String(attention)} hint="Manual review or unresolved supplier attempt" />
      </section>

      <div className="flex gap-2"><Link href="/admin/orders" className={`btn-sm ${!historyView ? "btn-gold" : "btn-outline-dark"}`}>Verified orders</Link><Link href="/admin/orders?view=history" className={`btn-sm ${historyView ? "btn-gold" : "btn-outline-dark"}`}>Payment audit history</Link></div>

      <form className="admin-card p-4 sm:p-5" action="/admin/orders">
        {historyView ? <input type="hidden" name="view" value="history" /> : null}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div><h2 className="text-sm font-extrabold text-white">Find orders</h2><p className="mt-1 text-xs text-slate-500">Combine filters to narrow the list.</p></div>
          <Link href="/admin/orders" className="text-xs font-semibold text-slate-400 underline decoration-white/20 underline-offset-4 hover:text-white">Clear all</Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <label className="text-xs font-semibold text-slate-400">Payment status<select name="payment" defaultValue={payment ?? ""} className="input-dark mt-1.5 !w-full !py-2.5"><option value="">All payment states</option>{PAYMENT_FILTERS.map((value) => <option key={value} value={value}>{value.replace(/_/g, " ")}</option>)}</select></label>
          <label className="text-xs font-semibold text-slate-400">Delivery status<select name="fulfilment" defaultValue={fulfilment ?? ""} className="input-dark mt-1.5 !w-full !py-2.5"><option value="">All fulfilment states</option>{FULFILMENT_FILTERS.map((value) => <option key={value} value={value}>{value.replace(/_/g, " ")}</option>)}</select></label>
          <label className="text-xs font-semibold text-slate-400">Store type<select name="store" defaultValue={store ?? ""} className="input-dark mt-1.5 !w-full !py-2.5"><option value="">All stores</option><option value="main">Main store</option><option value="reseller">Reseller stores</option></select></label>
          <label className="text-xs font-semibold text-slate-400">Network<select name="network" defaultValue={network ?? ""} className="input-dark mt-1.5 !w-full !py-2.5"><option value="">All networks</option><option value="MTN">MTN</option><option value="TELECEL">Telecel</option><option value="AIRTELTIGO">AirtelTigo</option></select></label>
          <label className="text-xs font-semibold text-slate-400">From date<input type="date" name="from" defaultValue={params?.from ?? ""} className="input-dark mt-1.5 !w-full !py-2.5" /></label>
          <label className="text-xs font-semibold text-slate-400">To date<input type="date" name="to" defaultValue={params?.to ?? ""} className="input-dark mt-1.5 !w-full !py-2.5" /></label>
          <label className="text-xs font-semibold text-slate-400 sm:col-span-2">Order reference<input name="reference" defaultValue={reference ?? ""} maxLength={80} placeholder="Search by reference" className="input-dark mt-1.5 !w-full !py-2.5" /></label>
        </div>
        <div className="mt-4 flex justify-end"><button className="btn-gold btn-sm min-w-32">Apply filters</button></div>
      </form>

      {heldOrders.length > 0 ? (
        <section className="admin-card border border-amber-300/20 p-4 sm:p-5" aria-label="Orders requiring review">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><h2 className="text-sm font-extrabold text-amber-100">Orders requiring review</h2><p className="mt-1 text-xs text-slate-400">These orders are in manual review. Open an order to inspect it before taking action.</p></div>
            <span className="rounded-full border border-amber-300/20 bg-amber-300/10 px-3 py-1 text-xs font-bold text-amber-100">{heldOrders.length} shown</span>
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{heldOrders.slice(0, 6).map((o) => <Link key={o.id} href={`/orders/${o.publicReference}`} className="rounded-xl border border-white/10 bg-slate-950/20 p-3 transition hover:border-amber-300/30"><div className="flex items-center justify-between gap-3"><span className="truncate font-mono text-xs font-bold text-white">{o.publicReference}</span><span className="shrink-0 text-[10px] font-bold uppercase tracking-wide text-amber-200">Review</span></div><p className="mt-1 text-xs text-slate-400">{o.network} · {o.capacityGb} GB · {o.resellerId ? "Reseller store" : "Main store"}</p></Link>)}</div>
        </section>
      ) : null}

      <section aria-label="Order list" className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2 px-1">
          <div><h2 className="text-lg font-extrabold text-white">Recent orders</h2><p className="mt-1 text-xs text-slate-500">Newest first · detailed diagnostics are available inside each order card.</p></div>
          {orders.length > 0 ? <span className="text-xs text-slate-500">{orders.length} result{orders.length === 1 ? "" : "s"}</span> : null}
        </div>
        {orders.length === 0 ? (
          <div className="admin-card px-5 py-14 text-center"><p className="text-base font-bold text-white">No orders match these filters</p><p className="mt-2 text-sm text-slate-400">Try changing or clearing one or more filters.</p><Link href="/admin/orders" className="btn-outline-dark btn-sm mt-5 inline-flex">Show all orders</Link></div>
        ) : orders.map((o) => {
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
          const reseller = o.resellerId ? resellerById.get(o.resellerId) : null;
          const resellerProfit = money.verified ? money.resellerProfitMinor : null;
          const adminProfit = money.adminProfitMinor;
          const storeName = reseller ? (reseller.storeName ?? `@${reseller.username}`) : "DataGHmart · Main store";
          const customerPhone = o.customer?.normalizedPhone ? maskPhone(o.customer.normalizedPhone) : "Not provided";
          return (
            <article key={o.id} className="admin-card overflow-hidden border border-white/[0.09] transition-colors hover:border-white/[0.16]">
              <div className="grid gap-4 p-4 sm:p-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(230px,0.8fr)] xl:items-center">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Link href={`/orders/${o.publicReference}`} className="break-all font-mono text-sm font-bold text-white hover:text-brand-goldHover">{o.publicReference}</Link>
                    <span className="text-[11px] text-slate-500">{new Date(o.createdAt).toLocaleString("en-GB")}</span>
                  </div>
                  <p className="mt-3 text-sm font-bold text-slate-100">{o.network} <span className="text-brand-goldLight">{o.capacityGb} GB</span> bundle</p>
                  <p className="mt-1 text-xs text-slate-400">{storeName}</p>
                  <p className="mt-1 text-xs text-slate-500">Customer · {customerPhone}</p>
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-xl border border-white/[0.06] bg-slate-950/20 p-3 sm:grid-cols-3 xl:border-0 xl:bg-transparent xl:p-0">
                  <Detail label="Customer paid" value={formatGHS(o.sellingPriceMinor)} emphasis />
                  <Detail label="Reseller profit" value={o.resellerId ? (resellerProfit != null ? formatGHS(resellerProfit) : "Unverified / not recorded") : "Direct sale"} />
                  <Detail label="Admin profit" value={adminProfit != null ? formatGHS(adminProfit) : money.verified ? "Unknown fee/cost" : "Unverified"} />
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between xl:flex-col xl:items-stretch">
                  <div className="flex flex-wrap gap-2"><PaymentPill status={o.paymentStatus} /><SupplierPill status={o.supplierStatus} /></div>
                  <Link href={`/orders/${o.publicReference}`} className="text-xs font-semibold text-slate-400 underline decoration-white/20 underline-offset-4 hover:text-white">View order details</Link>
                </div>
              </div>

              <details className="group border-t border-white/[0.07]">
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs font-semibold text-slate-400 transition hover:bg-white/[0.025] hover:text-slate-200 sm:px-5 [&::-webkit-details-marker]:hidden">
                  <span>Financial breakdown &amp; supplier diagnostics</span>
                  <span className="text-[10px] uppercase tracking-wider text-slate-500 group-open:hidden">Show details +</span><span className="hidden text-[10px] uppercase tracking-wider text-slate-500 group-open:inline">Hide details −</span>
                </summary>
                <div className="grid gap-5 border-t border-white/[0.06] bg-slate-950/15 px-4 py-4 sm:grid-cols-2 sm:px-5 xl:grid-cols-4">
                  <div className="space-y-3"><Detail label="Upstream cost (ledger/snapshot)" value={money.costMinor != null ? formatGHS(money.costMinor) : "Not recorded"} /><Detail label="Main-store base price" value={o.basePriceMinor != null ? formatGHS(o.basePriceMinor) : "—"} /></div>
                  <div className="space-y-3"><Detail label="Payment reference" value={latestIntent?.providerReference ?? "No payment reference"} /><Detail label="Route selected" value={o.homeSupplier?.displayName ?? "Not assigned"} /><Detail label="Supplier used" value={o.actualSupplier?.displayName ?? "Not recorded"} /></div>
                  <div className="sm:col-span-2 xl:col-span-2"><p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">Recent supplier attempts</p>{o.attempts.length === 0 ? <p className="mt-2 text-sm text-slate-400">No supplier attempts recorded.</p> : <div className="mt-2 space-y-2">{o.attempts.slice(0, 3).map((attempt) => <div key={attempt.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2"><Badge tone={attempt.status === "accepted" || attempt.status === "reconciled" ? "success" : attempt.status === "failed" ? "danger" : "warn"}>{attempt.status}</Badge><span className="text-xs text-slate-400">{attempt.responseCode || "No response code"} · key {attempt.idempotencyKey.slice(0, 8)}…</span></div>)}</div>}</div>
                </div>
              </details>

              <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.07] bg-white/[0.015] px-4 py-3 sm:px-5">
                <span className="mr-auto text-[11px] text-slate-500">{o.paymentStatus === "payment_verified" ? "Payment verified" : "Payment not yet verified"}{canRetryDispatch ? " · dispatch queued" : ""}</span>
                <ReconcileButton orderId={o.id} disabled={!unresolved && !canRetryDispatch} label={canRetryDispatch ? "Retry dispatch" : undefined} />
                <VerifyOrderPaymentButton provider={latestIntent?.provider} providerReference={latestIntent?.providerReference} disabled={!latestIntent || o.paymentStatus === "payment_verified"} />
                <DeleteUnverifiedOrderButton orderId={o.id} disabled={!canDelete} reason="Only failed/abandoned or 24-hour-old unpaid orders with no active payment or fulfilment attempt can be removed." />
              </div>
            </article>
          );
        })}
      </section>

      <p className="max-w-5xl text-xs leading-relaxed text-slate-500">Default view contains orders with verified payment, including refunded/chargeback records for audit. Use Payment audit history to inspect failed, pending, or otherwise unverifiable attempts. Profit is recognized only for verified orders; admin profit stays unknown when exact gateway-fee or cost data is unavailable.</p>
    </div>
  );
}
