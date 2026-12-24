import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatGHS } from "@/lib/money";
import { verifySinglePayment } from "@/lib/store-transactions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Payment confirmation", robots: { index: false, follow: false, googleBot: { index: false, follow: false } } };

export default async function PaymentConfirmationPage({
  params,
}: {
  params: Promise<{ reference: string }>;
}) {
  const { reference: rawReference } = await params;
  const reference = decodeURIComponent(rawReference).trim();
  if (!reference) notFound();

  let order = await db.internalOrder.findUnique({
    where: { publicReference: reference },
    select: {
      id: true,
      publicReference: true,
      resellerId: true,
      createdAt: true,
      sku: true,
      network: true,
      capacityGb: true,
      recipient: true,
      sellingPriceMinor: true,
      paymentStatus: true,
      supplierStatus: true,
    },
  });
  if (!order || order.resellerId !== null) notFound();

  // On the customer's return, recheck the payment server-side; never trust a URL claim.
  if (order.paymentStatus !== "payment_verified") {
    const intent = await db.paymentIntent.findFirst({
      where: { internalOrderId: order.id },
      orderBy: { createdAt: "desc" },
      select: { providerReference: true },
    });
    if (intent) await verifySinglePayment(intent.providerReference).catch(() => null);
    const refreshed = await db.internalOrder.findUnique({
      where: { id: order.id },
      select: {
        id: true,
        publicReference: true,
        resellerId: true,
        createdAt: true,
        sku: true,
        network: true,
        capacityGb: true,
        recipient: true,
        sellingPriceMinor: true,
        paymentStatus: true,
        supplierStatus: true,
      },
    });
    if (refreshed) order = refreshed;
  }

  const verified = order.paymentStatus === "payment_verified";
  const failed = ["payment_failed", "abandoned"].includes(order.paymentStatus);
  const paymentLabel = verified ? "Payment confirmed" : failed ? "Payment not confirmed" : "Confirmation in progress";
  const deliveryLabel = verified
    ? order.supplierStatus.replace(/_/g, " ")
    : failed
      ? "Not started"
      : "Waiting for payment confirmation";

  return (
    <main className="flex min-h-screen items-center justify-center bg-brand-surface px-4 py-10">
      <section className="w-full max-w-xl rounded-3xl border border-brand-line bg-white p-6 shadow-xl sm:p-9">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-2xl font-black text-emerald-700" aria-hidden="true">
          {verified ? "✓" : "•"}
        </div>
        <p className="mt-5 text-center text-xs font-black uppercase tracking-[0.18em] text-brand-goldHover">DataGHmart</p>
        <h1 className="mt-2 text-center text-2xl font-extrabold tracking-tight text-brand-navy sm:text-3xl">
          {verified ? "Thank you for your purchase" : failed ? "Payment not confirmed" : "We’re confirming your order"}
        </h1>
        <p className="mx-auto mt-2 max-w-md text-center text-sm leading-6 text-brand-muted">
          {verified
            ? "Your order is recorded on DataGHmart. Keep this order ID to check its progress."
            : failed
              ? "Your order ID is shown below. Check the payment status or return to the store."
              : "Your order is on DataGHmart while payment confirmation completes. You can open the tracker for live updates."}
        </p>

        <div className="mt-7 rounded-2xl bg-slate-50 p-4 sm:p-5">
          <p className="text-xs font-bold uppercase tracking-wide text-brand-muted">DataGHmart order ID</p>
          <p className="mt-1 break-all font-mono text-lg font-extrabold text-brand-navy" data-testid="order-reference">
            {order.publicReference}
          </p>
          <dl className="mt-4 divide-y divide-brand-line/70">
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-sm font-semibold text-brand-muted">Bundle</dt>
              <dd className="text-right text-sm font-extrabold text-brand-navy">{order.capacityGb}GB {order.network} <span className="block text-xs font-medium text-brand-muted">{order.sku}</span></dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-sm font-semibold text-brand-muted">Sent to</dt>
              <dd className="text-right font-mono text-sm font-bold text-brand-navy">{order.recipient}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-sm font-semibold text-brand-muted">Date</dt>
              <dd className="text-right text-sm font-bold text-brand-navy">{new Date(order.createdAt).toLocaleString("en-GB")}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-sm font-semibold text-brand-muted">Amount</dt>
              <dd className="text-right text-sm font-extrabold text-brand-navy">{formatGHS(order.sellingPriceMinor)}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-sm font-semibold text-brand-muted">Payment</dt>
              <dd className={`text-right text-sm font-extrabold ${verified ? "text-emerald-700" : failed ? "text-red-700" : "text-amber-700"}`}>{paymentLabel}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3 last:pb-0">
              <dt className="text-sm font-semibold text-brand-muted">Delivery</dt>
              <dd className="text-right text-sm font-bold capitalize text-brand-navy">{deliveryLabel}</dd>
            </div>
          </dl>
        </div>

        <Link href={`/orders/${encodeURIComponent(order.publicReference)}`} className="btn-gold mt-6 flex min-h-12 w-full items-center justify-center rounded-xl px-5 text-center font-extrabold">
          Open order tracker
        </Link>
        <Link href="/" className="mt-4 block text-center text-sm font-bold text-brand-navy underline underline-offset-4">
          Return to DataGHmart
        </Link>
      </section>
    </main>
  );
}
