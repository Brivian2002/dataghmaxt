import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { db } from "@/lib/db";
import { confirmBulkPaymentSuccess, getPaymentAdapter } from "@/lib/payments";
import { formatGHC } from "@/lib/money";
import { maskPhone } from "@/lib/phone";
import { PAYMENT_STATUS } from "@/lib/state";

export const dynamic = "force-dynamic";
export const metadata = { title: "Bulk Payment Status", robots: { index: false, follow: false, googleBot: { index: false, follow: false } } };

export default async function MainBulkCheckoutStatusPage({ params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;
  const publicReference = decodeURIComponent(reference);
  let bulk = await db.bulkCheckout.findUnique({
    where: { publicReference },
    include: { items: { orderBy: { createdAt: "asc" }, include: { internalOrder: true } } },
  });
  if (!bulk || bulk.storeScope !== "main" || bulk.resellerId !== null) notFound();

  let verificationMismatch = false;
  if (![PAYMENT_STATUS.PAYMENT_VERIFIED, PAYMENT_STATUS.PAYMENT_FAILED].includes(bulk.paymentStatus as never) && bulk.provider === "paystack") {
    try {
      const verified = await getPaymentAdapter("paystack").verify(bulk.providerReference);
      if (verified.status === "payment_verified" && verified.reference === bulk.providerReference) {
        const confirmation = await confirmBulkPaymentSuccess(bulk.providerReference, {
          amountMinor: verified.amountMinor,
          currency: verified.currency,
          gatewayFeeMinor: verified.feeMinor,
        });
        verificationMismatch = confirmation.mismatch;
      } else if (verified.status === "payment_failed" && verified.reference === bulk.providerReference) {
        await db.$transaction(async (tx) => {
          const failed = await tx.bulkCheckout.updateMany({
            where: { id: bulk!.id, paymentStatus: { in: ["created", PAYMENT_STATUS.PAYMENT_PENDING] } },
            data: { paymentStatus: PAYMENT_STATUS.PAYMENT_FAILED },
          });
          if (!failed.count) return;
          const orderIds = bulk!.items.map((item) => item.internalOrderId);
          if (orderIds.length) {
            await tx.internalOrder.updateMany({
              where: { id: { in: orderIds }, paymentStatus: { in: ["created", "awaiting_payment", PAYMENT_STATUS.PAYMENT_PENDING] } },
              data: { paymentStatus: PAYMENT_STATUS.PAYMENT_FAILED },
            });
          }
        });
      }
    } catch {
      // The order stays pending when Paystack verification is unavailable.
    }
    bulk = await db.bulkCheckout.findUnique({
      where: { publicReference },
      include: { items: { orderBy: { createdAt: "asc" }, include: { internalOrder: true } } },
    });
    if (!bulk || bulk.storeScope !== "main" || bulk.resellerId !== null) notFound();
  }

  const paymentMessage = verificationMismatch
    ? "Payment total or currency did not match. Bundles remain undispatched while this is reviewed."
    : bulk.paymentStatus === PAYMENT_STATUS.PAYMENT_VERIFIED
      ? "Payment confirmed. Each bundle is being processed separately."
      : bulk.paymentStatus === PAYMENT_STATUS.PAYMENT_FAILED
        ? "Payment was not confirmed. No bundle was dispatched."
        : "Payment is being confirmed. Delivery starts only after the full total is verified.";
  const statusTone = bulk.paymentStatus === PAYMENT_STATUS.PAYMENT_VERIFIED
    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
    : bulk.paymentStatus === PAYMENT_STATUS.PAYMENT_FAILED || verificationMismatch
      ? "border-red-200 bg-red-50 text-red-800"
      : "border-brand-gold/30 bg-brand-goldLight/30 text-brand-navy";

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:py-10">
        <Link href="/" className="text-sm font-semibold text-brand-navy">← Back to DataGHmart</Link>
        <p className="section-eyebrow mt-8">Main-store aggregate · {bulk.publicReference}</p>
        <h1 className="mt-2 text-3xl font-extrabold text-brand-navy">Bulk payment status</h1>
        <div className={`mt-6 rounded-2xl border px-5 py-4 text-sm ${statusTone}`}>
          <p className="font-extrabold">{paymentMessage}</p>
          <p className="mt-1 text-xs opacity-80">One payment: {formatGHC(bulk.amountMinor)} · Reference: {bulk.providerReference}</p>
          <p className="mt-1 text-xs opacity-80">Overall delivery: {bulk.fulfilmentStatus.replaceAll("_", " ")}</p>
        </div>
        {bulk.paymentStatus !== PAYMENT_STATUS.PAYMENT_VERIFIED && bulk.paymentStatus !== PAYMENT_STATUS.PAYMENT_FAILED ? (
          <Link href={`/bulk/${encodeURIComponent(bulk.publicReference)}`} className="btn-outline btn-sm mt-4 inline-flex min-h-10">Check payment status</Link>
        ) : null}

        <section className="mt-8 card p-5 sm:p-6">
          <h2 className="text-lg font-extrabold text-brand-navy">Individual delivery trackers</h2>
          <p className="mt-1 text-sm text-brand-muted">Each recipient is processed as a separate bundle order after the aggregate payment is verified.</p>
          <div className="mt-4 space-y-3">
            {bulk.items.map(({ internalOrder: order }) => (
              <Link key={order.id} href={`/orders/${encodeURIComponent(order.publicReference)}`} className="block rounded-2xl border border-brand-line p-4 transition hover:border-brand-gold">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div><p className="font-extrabold text-brand-navy">{order.network} · {order.capacityGb}GB</p><p className="mt-1 text-xs text-brand-muted">{maskPhone(order.recipient)} · {order.publicReference}</p></div>
                  <div className="text-right"><p className="font-bold text-brand-navy">{formatGHC(order.sellingPriceMinor)}</p><p className="mt-1 text-xs font-semibold text-brand-muted">{order.supplierStatus.replaceAll("_", " ")}</p></div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
