import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { fetchMashupPackages, getStorefrontCatalogue } from "@/lib/current-store";
import { Logo } from "@/components/ui";
import { SiteFooter } from "@/components/storefront";
import { BuyFlow } from "@/components/buy-flow";
import { MashupCard } from "@/components/mashup-card";

/**
 * Public reseller storefront - dataghmart.com/<username> (spec section 7).
 * Every order started here is permanently attributed to this reseller via the
 * locked agent code; the customer never sees or edits the attribution.
 */

async function getStorefront(username: string) {
  const slug = username.toLowerCase();
  const reseller = await db.reseller.findUnique({
    where: { username: slug },
    include: { user: { select: { status: true } } },
  });
  if (!reseller || reseller.status !== "active" || reseller.user.status !== "active") return null;
  return reseller;
}

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
  const { username } = await params;
  const store = await getStorefront(username);
  if (!store) return { title: "Storefront not found" };
  return {
    title: store.storeName ?? `@${store.username}`,
    description: store.storeTagline ?? `Buy MTN, Telecel and AirtelTigo data bundles from ${store.storeName ?? store.username}, powered by DataGHmart.`,
  };
}

const HOW_IT_WORKS = [
  { title: "Pick your bundle", body: "Choose MTN, Telecel or AirtelTigo and the capacity you need." },
  { title: "Pay securely by card", body: "Visa-hosted checkout. We never see or store your card details." },
  { title: "Data lands on the number", body: "Non-expiry bundles delivered to the recipient, usually within minutes." },
];

export default async function ResellerStorefrontPage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const store = await getStorefront(username);
  if (!store) notFound();

  const products = await getStorefrontCatalogue();
  const mashupPackages = await fetchMashupPackages();
  const storeName = store.storeName ?? `@${store.username}`;
  const waNumber = (store.storeWhatsApp ?? "").replace(/[^0-9]/g, "");
  const shareText = encodeURIComponent(`Buy affordable MTN, Telecel and AirtelTigo data bundles on ${storeName} - non-expiry, delivered fast:`);

  return (
    <div className="flex min-h-screen flex-col">
      {/* Storefront header */}
      <header className="sticky top-0 z-40 border-b border-brand-line/70 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
          <div className="flex items-center gap-3">
            <Link href="/" aria-label="DataGHmart home"><Logo /></Link>
            <span className="hidden h-6 w-px bg-brand-line sm:block" />
            <span className="hidden text-sm font-bold text-brand-navy sm:inline">{storeName}</span>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/track" className="hidden text-sm font-semibold text-brand-navy hover:text-brand-goldHover sm:inline-flex">Track order</Link>
            <a href="#buy" className="btn-gold btn-sm">
              Buy Data Now
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10">
        {/* Hero */}
        <section className="overflow-hidden rounded-3xl bg-brand-navy px-6 py-12 text-white sm:px-10">
          <p className="chip bg-brand-gold/20 text-brand-goldLight">Official reseller \u00b7 Powered by DataGHmart</p>
          <h1 className="mt-4 text-3xl font-extrabold sm:text-4xl">{storeName}</h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-brand-fog sm:text-base">
            {store.storeTagline ?? "Ghana's cheapest non-expiry data bundles - MTN, Telecel and AirtelTigo, delivered straight to your number."}
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <a href="#buy" className="btn-gold">
              Buy a bundle
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            </a>
            {waNumber ? (
              <a href={`https://wa.me/${waNumber}`} target="_blank" rel="noopener noreferrer" className="btn-on-dark">WhatsApp support</a>
            ) : null}
            <a href={`https://wa.me/?text=${shareText}`} target="_blank" rel="noopener noreferrer" className="btn-on-dark">Share this store</a>
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            {[
              ["10 min - 24 h", "Typical delivery window"],
              ["No expiry", "Bundles never expire"],
              ["Visa checkout", "Secure hosted card payments"],
            ].map(([big, small]) => (
              <div key={small} className="rounded-2xl border border-white/10 bg-white/5 px-5 py-4">
                <p className="text-lg font-extrabold text-brand-goldLight">{big}</p>
                <p className="mt-1 text-xs text-brand-fog">{small}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Buy flow */}
        <section id="buy" className="mt-12 scroll-mt-24">
          <p className="section-eyebrow">No account needed</p>
          <h2 className="mt-1 text-2xl font-extrabold text-brand-navy sm:text-3xl">Buy a data bundle from {storeName}</h2>
          <div className="underline-bar" />
          <div className="mt-8">
            <Suspense fallback={<p className="text-sm text-brand-muted">Loading bundles\u2026</p>}>
              <BuyFlow
                products={products.map((p) => ({
                  sku: p.sku,
                  network: p.network,
                  capacityGb: p.capacityGb,
                  displayName: p.displayName,
                  priceMinor: p.priceMinor,
                  originalPriceMinor: p.originalPriceMinor,
                }))}
                lockedResellerCode={store.code}
                lockedStoreName={storeName}
              />
            </Suspense>
          </div>
        </section>

        {/* MTN MashUp - same live supplier feed as the main store */}
        <section className="mt-10">
          <p className="section-eyebrow">Also available here</p>
          <h2 className="mt-1 text-2xl font-extrabold text-brand-navy sm:text-3xl">MTN MashUp live offers</h2>
          <div className="underline-bar" />
          <div className="mt-6">
            <MashupCard packages={mashupPackages} storeName={storeName} storeWhatsapp={waNumber} />
          </div>
        </section>

        {/* How it works */}
        <section className="mt-14">
          <h2 className="section-title">How it works</h2>
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            {HOW_IT_WORKS.map((s, i) => (
              <div key={s.title} className="card p-6">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-gold/15 text-sm font-extrabold text-brand-goldHover">{i + 1}</span>
                <p className="mt-3 font-extrabold text-brand-navy">{s.title}</p>
                <p className="mt-1 text-sm text-brand-muted">{s.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Attribution note */}
        <section className="mt-10 card border-l-4 border-l-brand-gold p-5">
          <p className="text-sm text-brand-muted">
            <span className="font-bold text-brand-navy">Why this page looks familiar:</span> {storeName} is an independent reseller running on
            the DataGHmart platform. Prices, fulfilment, payments and support are handled by DataGHmart&apos;s licensed infrastructure -
            every purchase you make here is credited to {storeName} automatically.
          </p>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
