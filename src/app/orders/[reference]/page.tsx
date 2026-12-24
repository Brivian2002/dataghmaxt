import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { OrderTracker } from "@/components/order-tracker";
import { maskPhone } from "@/lib/phone";
import { orderStage, fourStageTracker } from "@/lib/state";
import { getSessionUser } from "@/lib/auth";
import { computeOrderMoney, ledgerByOrder } from "@/lib/finance";
import { formatGHS } from "@/lib/money";

export const metadata = { title: "Order Status" };

function Row({ label, value, strong }: { label: string; value: React.ReactNode; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-brand-line/60 py-2 last:border-0">
      <span className="text-xs font-bold uppercase tracking-wide text-brand-muted">{label}</span>
      <span className={`text-right text-sm ${strong ? "font-extrabold text-brand-navy" : "font-semibold text-brand-navy/90"}`}>{value}</span>
    </div>
  );
}

export default async function OrderPage({ params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;
  const order = await db.internalOrder.findUnique({
    where: { publicReference: decodeURIComponent(reference) },
    include: {
      actualSupplier: { select: { displayName: true } },
      intents: { orderBy: { createdAt: "desc" }, take: 1, select: { provider: true, providerReference: true, status: true, verifiedAt: true } },
    },
  });
  if (!order) notFound();
  const orderReseller = order.resellerId
    ? await db.reseller.findUnique({ where: { id: order.resellerId }, select: { username: true, storeName: true } })
    : null;

  const stage = orderStage(order.paymentStatus, order.supplierStatus);
  const four = fourStageTracker(order.paymentStatus, order.supplierStatus);
  const intent = order.intents[0] ?? null;

  // Store-origin transparency: always show which store the purchase belongs
  // to and offer the way back to it (user requirement 1).
  const storeName = orderReseller?.storeName ?? `@${orderReseller?.username ?? ""}`;
  const storeHref = orderReseller ? `/${orderReseller.username}` : "/";

  // Financial breakdown is visible to staff (admin) and to the reseller who
  // owns the sale - never to the general public via the shareable link.
  const user = await getSessionUser();
  const isStaff = user?.role === "super_admin" || user?.role === "admin";
  const isOwningReseller = user?.role === "reseller" && order.resellerId != null
    ? (await db.reseller.findUnique({ where: { id: order.resellerId }, select: { userId: true } }))?.userId === user.id
    : false;

  let financials: React.ReactNode = null;
  if (isStaff || isOwningReseller) {
    const ledger = await ledgerByOrder([order.id]);
    const money = computeOrderMoney(order, ledger.get(order.id) ?? []);
    financials = (
      <section className="card mt-8 p-6">
        <h2 className="text-lg font-extrabold text-brand-navy">Financial record</h2>
        <p className="mt-1 text-xs text-brand-muted">Recorded from verified payment, fulfilment and profit-sharing entries - every cedi accounted for.</p>
        <div className="mt-4">
          <Row label="Order ID" value={<span className="font-mono">{order.publicReference}</span>} />
          <Row label="Customer" value={maskPhone(order.recipient)} />
          <Row label="Store" value={orderReseller ? storeName : "DataGHmart (main store)"} />
          <Row label="Bundle" value={`${order.network} ${order.capacityGb}GB`} />
          <Row label="Customer payment" value={money.verified ? formatGHS(money.saleMinor) : `${formatGHS(order.sellingPriceMinor)} (pending)`} strong />
          {isStaff ? (
            <>
              <Row label="Original cost price" value={order.costPriceMinor != null ? formatGHS(order.costPriceMinor) : "not recorded (legacy order)"} />
              <Row label="Admin price (base)" value={order.basePriceMinor != null ? formatGHS(order.basePriceMinor) : "not recorded (legacy order)"} />
              <Row label="Reseller profit" value={orderReseller ? (money.resellerProfitMinor > 0 || money.verified ? formatGHS(money.resellerProfitMinor) : "not yet credited") : "— (direct sale)"} />
              <Row label="Gateway fee" value={money.gatewayFeeKnown ? formatGHS(money.gatewayFeeMinor) : "not recorded"} />
              <Row label="Admin profit" value={money.adminProfitMinor != null ? formatGHS(money.adminProfitMinor) : money.verified ? "unknown (fee/cost missing)" : "pending verification"} strong />
            </>
          ) : (
            <Row label="Your profit" value={money.verified ? formatGHS(money.resellerProfitMinor) : "credits when payment verifies"} strong />
          )}
          <Row label="Payment reference" value={intent ? <span className="font-mono text-xs">{intent.providerReference}</span> : "—"} />
          <Row label="Payment verification" value={intent?.verifiedAt ? `verified ${new Date(intent.verifiedAt).toLocaleString("en-GB")}` : order.paymentStatus.replace(/_/g, " ")} />
          <Row label="Delivery status" value={order.supplierStatus.replace(/_/g, " ")} />
          <Row label="Placed" value={new Date(order.createdAt).toLocaleString("en-GB")} />
          <Row label="Last update" value={new Date(order.updatedAt).toLocaleString("en-GB")} />
        </div>
      </section>
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">
        <h1 className="text-3xl font-extrabold text-brand-navy">Track your order</h1>
        <div className="underline-bar" />
        <p className="mt-4 text-sm font-semibold text-brand-navy/80">
          {orderReseller
            ? <>This purchase was made from <Link href={storeHref} className="text-brand-goldHover underline">{storeName}</Link>.</>
            : "This purchase was made on the DataGHmart main store."}
        </p>
        <Link href={storeHref} className="btn-gold btn-sm mt-3 inline-flex">
          Return to {orderReseller ? storeName : "the store"}
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </Link>
        <div className={`mt-6 rounded-2xl border px-4 py-3 text-sm ${order.paymentStatus === "payment_verified" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : order.paymentStatus === "payment_failed" || order.paymentStatus === "abandoned" ? "border-red-200 bg-red-50 text-red-800" : "border-brand-gold/30 bg-brand-goldLight/30 text-brand-navy"}`}>
          <p className="font-extrabold">{order.paymentStatus === "payment_verified" ? "Payment successful — congratulations." : order.paymentStatus === "payment_failed" || order.paymentStatus === "abandoned" ? "Payment was not confirmed." : order.paymentStatus === "refunded" || order.paymentStatus === "refund_pending" || order.paymentStatus === "chargeback" ? "Refund status in progress." : "Payment pending — we are confirming your checkout."}</p>
          <p className="mt-1 text-xs opacity-80">This order remains on DataGHmart while payment verification and delivery updates are completed.</p>
        </div>
        <div className="mt-8">
          <OrderTracker
            initial={{
              reference: order.publicReference,
              paymentProvider: order.resellerId === null ? intent?.provider ?? null : null,
              sku: order.sku,
              network: order.network,
              capacityGb: order.capacityGb,
              amountMinor: order.sellingPriceMinor,
              recipient: maskPhone(order.recipient),
              paymentStatus: order.paymentStatus,
              supplierStatus: order.supplierStatus,
              stage,
              supplierName: order.actualSupplier?.displayName ?? null,
              createdAt: order.createdAt.toISOString(),
              updatedAt: order.updatedAt.toISOString(),
              fourStage: { current: four.step, stages: four.stages, terminal: four.terminal, awaitingPayment: four.awaitingPayment },
            }}
          />
        </div>
        {financials}
      </main>
      <SiteFooter />
    </div>
  );
}
