import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/db";
import { OrderTracker } from "@/components/order-tracker";
import { ResellerSiteFooter } from "@/components/storefront";
import { maskPhone } from "@/lib/phone";
import { orderStage, fourStageTracker } from "@/lib/state";

export const metadata = { title: "Order Status", robots: { index: false, follow: false, googleBot: { index: false, follow: false } } };

function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "S";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

/**
 * Store-branded order status page: customers who buy from a reseller's
 * storefront are returned HERE after the hosted checkout (Paystack
 * callback_url) so they land back inside the store where the purchase started
 * - never on a foreign site (user requirement 1).
 */
export default async function StoreOrderStatusPage({ params }: { params: Promise<{ username: string; reference: string }> }) {
  const { username, reference } = await params;
  const slug = username.toLowerCase();
  const reseller = await db.reseller.findUnique({
    where: { username: slug },
    include: { user: { select: { status: true } } },
  });
  if (!reseller || reseller.status !== "active" || reseller.user.status !== "active") notFound();

  const order = await db.internalOrder.findUnique({
    where: { publicReference: decodeURIComponent(reference) },
    include: { actualSupplier: { select: { displayName: true } } },
  });
  if (!order) notFound();
  // A store page only shows its own sales; anything else goes to the generic tracker.
  if (order.resellerId !== reseller.id) redirect(`/orders/${encodeURIComponent(order.publicReference)}`);

  const stage = orderStage(order.paymentStatus, order.supplierStatus);
  const four = fourStageTracker(order.paymentStatus, order.supplierStatus);
  const storeName = reseller.storeName ?? `@${reseller.username}`;
  const waNumber = (reseller.storeWhatsApp ?? "").replace(/[^0-9]/g, "");

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-brand-line/70 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
          <Link href={`/${reseller.username}`} aria-label={storeName} className="flex items-center gap-2.5">
            {reseller.storeLogoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- white-label logo from any https host
              <img src={reseller.storeLogoUrl} alt={`${storeName} logo`} className="h-9 w-9 rounded-xl object-cover" />
            ) : (
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-gold text-sm font-black text-brand-navy shadow-pop">{initialsOf(storeName)}</span>
            )}
            <span className="text-base font-extrabold tracking-tight text-brand-navy">{storeName}</span>
          </Link>
          {waNumber ? (
            <a href={`https://wa.me/${waNumber}`} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-brand-line px-3 py-1.5 text-sm font-semibold text-brand-navy hover:border-brand-gold">WhatsApp support</a>
          ) : null}
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">
        <nav className="text-sm text-brand-muted">
          <Link href={`/${reseller.username}`} className="font-semibold text-brand-navy hover:text-brand-goldHover">← Back to {storeName}</Link>
        </nav>
        <h1 className="mt-4 text-3xl font-extrabold text-brand-navy">Track your order</h1>
        <p className="mt-2 text-sm text-brand-muted">Your purchase from {storeName} - payment and delivery update live on this page.</p>
        <div className="underline-bar" />
        <div className={`mt-6 rounded-2xl border px-4 py-3 text-sm ${order.paymentStatus === "payment_verified" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : order.paymentStatus === "payment_failed" || order.paymentStatus === "abandoned" ? "border-red-200 bg-red-50 text-red-800" : "border-brand-gold/30 bg-brand-goldLight/30 text-brand-navy"}`}>
          <p className="font-extrabold">{order.paymentStatus === "payment_verified" ? "Payment successful — congratulations." : order.paymentStatus === "payment_failed" || order.paymentStatus === "abandoned" ? "Payment was not confirmed." : order.paymentStatus === "refunded" || order.paymentStatus === "refund_pending" || order.paymentStatus === "chargeback" ? "Refund status in progress." : "Payment pending — we are confirming your checkout."}</p>
          <p className="mt-1 text-xs opacity-80">Your order stays on this DataGHmart storefront while payment verification and delivery updates are completed.</p>
        </div>
        <div className="mt-8">
          <OrderTracker
            initial={{
              reference: order.publicReference,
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
      </main>
      <ResellerSiteFooter storeName={storeName} username={reseller.username} logoUrl={reseller.storeLogoUrl} tagline={reseller.storeTagline} whatsapp={reseller.storeWhatsApp} supportPhone={reseller.storeSupportPhone} />
    </div>
  );
}
