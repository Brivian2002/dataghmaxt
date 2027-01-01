import { Suspense } from "react";
import Link from "next/link";
import { fetchMashupPackages, getStorefrontCatalogue } from "@/lib/current-store";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { StoreChrome } from "@/components/store-chrome";
import { BundleTabs } from "@/components/bundle-tabs";
import { BuyFlow } from "@/components/buy-flow";
import { BRAND } from "@/lib/brand";
import { formatGHC, formatGHCFrom } from "@/lib/money";
import type { Metadata } from "next";
import { NETWORK_LANDING_PAGES } from "@/lib/network-landing-pages";

const buyPageMetadata: Metadata = {
  title: "Buy Ghana Data Bundles Online",
  description: "Compare current MTN, Telecel, AirtelTigo and MTN MashUp data bundles in Ghana cedis. Enter a recipient number, pay by mobile money or card, and track delivery.",
  alternates: { canonical: "/buy" },
  openGraph: {
    title: "Buy Ghana Data Bundles Online | DataGHmart",
    description: "Compare live MTN, Telecel, AirtelTigo and MTN MashUp offers, then check out and track your order.",
    url: "/buy",
    images: [{ url: "/logo.png", width: 512, height: 512, alt: "DataGHmart logo" }],
  },
};

export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<Metadata> {
  const params = await searchParams;
  const networkCode = typeof params.network === "string" ? params.network.toUpperCase() : "";
  const network = NETWORK_LANDING_PAGES.find((item) => item.code === networkCode);
  const filteredNetwork = network && Object.keys(params).every((key) => key === "network") ? network : null;
  const canonical = filteredNetwork ? `/buy/${filteredNetwork.slug}` : "/buy";

  return {
    ...buyPageMetadata,
    title: filteredNetwork?.title ?? buyPageMetadata.title,
    description: filteredNetwork?.description ?? buyPageMetadata.description,
    alternates: { canonical },
    openGraph: {
      title: filteredNetwork ? `${filteredNetwork.title} | DataGHmart` : "Buy Ghana Data Bundles Online | DataGHmart",
      description: filteredNetwork?.description ?? "Compare live MTN, Telecel, AirtelTigo and MTN MashUp offers, then check out and track your order.",
      url: canonical,
      images: [{ url: "/logo.png", width: 512, height: 512, alt: "DataGHmart logo" }],
    },
  };
}
export const dynamic = "force-dynamic";

export default async function BuyPage() {
  const [products, mashupPackages] = await Promise.all([getStorefrontCatalogue(), fetchMashupPackages()]);
  const bundles = products.map((p) => ({
    sku: p.sku,
    network: p.network,
    capacityGb: p.capacityGb,
    displayName: p.displayName,
    priceMinor: p.priceMinor,
    originalPriceMinor: p.originalPriceMinor,
    isOnSale: p.isOnSale,
  }));
  const cheapest = products.length ? Math.min(...products.map((p) => p.priceMinor)) : 0;
  const networks = NETWORK_LANDING_PAGES.map((network) => {
    const offers = products.filter((product) => product.network === network.code);
    return { ...network, lowest: offers.length ? Math.min(...offers.map((offer) => offer.priceMinor)) : null };
  });

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <StoreChrome />
      <main className="flex-1">
        {/* Page hero */}
        <section className="relative isolate overflow-hidden bg-brand-navy">
          <div aria-hidden="true" className="absolute -right-20 -top-24 h-72 w-72 rounded-full bg-brand-gold/15 blur-3xl" />
          <div className="relative mx-auto max-w-6xl px-4 py-12">
            <p className="chip border border-brand-gold/40 bg-brand-gold/10 text-brand-goldLight">No account needed</p>
            <h1 className="mt-4 text-3xl font-extrabold text-white sm:text-4xl">Buy data bundles in Ghana</h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-brand-fog sm:text-base">
              Select a network, pick a bundle, enter the recipient number and pay by mobile money or card. Payments are verified server-side before your bundle is dispatched.
            </p>
            <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-xs font-semibold text-brand-fog">
              <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-brand-gold" /> Live prices from {products.length} bundles</span>
              {cheapest ? <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-brand-gold" /> Offers from {formatGHCFrom(cheapest)}</span> : null}
              <span className="inline-flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-brand-gold" /> Check offer terms before paying</span>
            </div>
          </div>
        </section>

        <section id="choose-bundle" className="mx-auto w-full max-w-6xl px-4 py-10">
          {products.length === 0 ? (
            <div className="rounded-xl border border-brand-gold/50 bg-brand-goldLight/40 px-4 py-3 text-sm text-brand-navy">
              Our bundle catalogue is syncing from our supplier stores right now. Please check back shortly.
            </div>
          ) : null}
          <div className="mt-2">
            <Suspense fallback={<p className="text-sm text-brand-muted">Loading bundles...</p>}>
              <BuyFlow
                products={products.map((p) => ({
                  sku: p.sku,
                  network: p.network,
                  capacityGb: p.capacityGb,
                  displayName: p.displayName,
                  priceMinor: p.priceMinor,
                  originalPriceMinor: p.originalPriceMinor,
                }))}
                mashupPackages={mashupPackages}
              />
            </Suspense>
          </div>
        </section>

        {/* Full price list */}
        <section className="bg-white py-12">
          <div className="mx-auto max-w-6xl px-4">
            <h2 className="section-title text-center">Full price list</h2>
            <p className="mx-auto mt-3 max-w-xl text-center text-sm text-brand-muted">
              Compare every bundle across networks, including MTN MashUp combos.
            </p>
            <div className="mt-8">
              {bundles.length === 0 && !mashupPackages.length ? (
                <p className="text-center text-sm text-brand-muted">Catalogue is syncing - please check back shortly.</p>
              ) : (
                <BundleTabs bundles={bundles} mashupPackages={mashupPackages} />
              )}
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-4 pb-12">
          <h2 className="section-title">Compare Ghana data bundles by network</h2>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-brand-muted">Choose the recipient’s network to see the current available bundle sizes and prices. Prices and availability can change, so review the quote and the offer’s validity before paying.</p>
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {networks.map((network) => (
              <div key={network.code} className="card flex flex-col items-start p-5">
                <h3 className="text-lg font-extrabold text-brand-navy">{network.name} data bundles</h3>
                <p className="mt-2 text-sm text-brand-muted">{network.lowest !== null ? `Current offers from ${formatGHC(network.lowest)}.` : "Check current availability in the catalogue."}</p>
                <Link href={`/buy/${network.slug}`} className="mt-4 text-sm font-bold text-brand-goldHover underline underline-offset-4">Browse {network.name} bundles</Link>
              </div>
            ))}
          </div>
          <div className="mt-8 grid gap-4 text-sm leading-relaxed text-brand-muted sm:grid-cols-2">
            <div className="card p-5"><h3 className="font-extrabold text-brand-navy">Buying for yourself or someone else</h3><p className="mt-2">You can use guest checkout. Enter the Ghana recipient number carefully, choose the correct network and review the bundle and price before continuing.</p></div>
            <div className="card p-5"><h3 className="font-extrabold text-brand-navy">Payment and order updates</h3><p className="mt-2">Pay using the available hosted checkout options. Processing begins after payment is confirmed; keep your order reference to <Link href="/track" className="font-bold text-brand-goldHover underline">track progress</Link> or <Link href="/contact" className="font-bold text-brand-goldHover underline">ask support</Link> for help.</p></div>
          </div>
        </section>

        {/* Need a hand? */}
        <section className="mx-auto max-w-6xl px-4 py-10">
          <div className="dark-panel flex flex-wrap items-center justify-between gap-4 p-7">
            <div>
              <p className="section-eyebrow text-brand-goldLight">Need a hand?</p>
              <h2 className="mt-1.5 text-2xl font-extrabold text-white">Our team is one message away</h2>
              <p className="mt-2 max-w-lg text-sm leading-relaxed text-brand-fog">
                Questions about a bundle, a MashUp combo or a delivery? Reach support on WhatsApp ({BRAND.whatsapp}) — every purchase and its live tracking happen right here on the site.
              </p>
            </div>
            <a
              href={`${BRAND.whatsappChatUrl}&text=${encodeURIComponent("Hello DataGHmart, I have a question about a bundle.")}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-gold"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.04 2a9.9 9.9 0 0 0-8.4 15.2L2 22l4.9-1.6A9.9 9.9 0 1 0 12.04 2Zm5.8 14.2c-.3.8-1.5 1.5-2.1 1.5-.6.1-1.3.1-2-.1a17 17 0 0 1-3.6-1.6 13.6 13.6 0 0 1-4-4.3c-.4-.7-.9-1.6-.9-2.5s.5-1.7.9-2c.3-.3.6-.4.9-.4h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.5.5c-.2.2-.3.4-.1.7a10.6 10.6 0 0 0 4.7 4.1c.3.1.5.1.7-.1l1.2-1.4c.2-.3.4-.3.7-.2l2.1 1c.3.2.5.3.6.4.1.3.1.9-.2 1.6Z" /></svg>
              Contact support
            </a>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
