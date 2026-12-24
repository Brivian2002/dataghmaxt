import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatGHC } from "@/lib/money";
import { maskPhone } from "@/lib/phone";

export const metadata = { title: "Bulk Checkout Status", robots: { index: false, follow: false, googleBot: { index: false, follow: false } } };

export default async function BulkCheckoutStatusPage({ params }: { params: Promise<{ username: string; reference: string }> }) {
  const { username, reference } = await params;
  const reseller = await db.reseller.findUnique({ where: { username: username.toLowerCase() }, include: { user: { select: { status: true } } } });
  if (!reseller || reseller.status !== "active" || reseller.user.status !== "active") notFound();
  const bulk = await db.bulkCheckout.findUnique({ where: { publicReference: decodeURIComponent(reference) }, include: { items: { orderBy: { createdAt: "asc" }, include: { internalOrder: true } } } });
  if (!bulk || bulk.resellerId !== reseller.id) notFound();
  const storeName = reseller.storeName ?? `@${reseller.username}`;
  const paymentMessage = bulk.paymentStatus === "payment_verified" ? "Payment confirmed — each bundle is being processed. Track delivery individually below." : bulk.paymentStatus === "payment_failed" ? "Payment was not confirmed. No bundle was dispatched." : "Payment is being confirmed. Delivery starts only after the full total is verified.";
  return (
    <main className="mx-auto min-h-screen w-full max-w-4xl px-4 py-10">
      <Link href={`/${reseller.username}`} className="text-sm font-semibold text-brand-navy">← Back to {storeName}</Link>
      <p className="section-eyebrow mt-8">Aggregate checkout · {bulk.publicReference}</p>
      <h1 className="mt-2 text-3xl font-extrabold text-brand-navy">Bulk payment status</h1>
      <div className={`mt-6 rounded-2xl border px-5 py-4 text-sm ${bulk.paymentStatus === "payment_verified" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : bulk.paymentStatus === "payment_failed" ? "border-red-200 bg-red-50 text-red-800" : "border-brand-gold/30 bg-brand-goldLight/30 text-brand-navy"}`}>
        <p className="font-extrabold">{paymentMessage}</p>
        <p className="mt-1 text-xs opacity-80">One aggregate total: {formatGHC(bulk.amountMinor)} · Payment reference: {bulk.providerReference}</p>
      </div>
      <section className="mt-8 card p-5">
        <h2 className="text-lg font-extrabold text-brand-navy">Individual delivery trackers</h2>
        <p className="mt-1 text-sm text-brand-muted">Each recipient remains an ordinary order with its own payment and supplier timeline.</p>
        <div className="mt-4 space-y-3">
          {bulk.items.map(({ internalOrder: order }) => (
            <Link key={order.id} href={`/${reseller.username}/orders/${encodeURIComponent(order.publicReference)}`} className="block rounded-2xl border border-brand-line p-4 transition hover:border-brand-gold">
              <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-extrabold text-brand-navy">{order.network} · {order.capacityGb}GB</p><p className="mt-1 text-xs text-brand-muted">{maskPhone(order.recipient)} · {order.publicReference}</p></div><div className="text-right"><p className="font-bold text-brand-navy">{formatGHC(order.sellingPriceMinor)}</p><p className="mt-1 text-xs font-semibold text-brand-muted">{order.supplierStatus.replaceAll("_", " ")}</p></div></div>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
