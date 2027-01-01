import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { StoreChrome } from "@/components/store-chrome";
import { getStorefrontCatalogue } from "@/lib/current-store";
import { formatGHC, formatGHCFrom } from "@/lib/money";
import { getNetworkLandingPage } from "@/lib/network-landing-pages";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ network: string }> }): Promise<Metadata> {
  const { network: slug } = await params;
  const network = getNetworkLandingPage(slug);
  if (!network) {
    return { title: "Network data bundles", robots: { index: false, follow: false } };
  }

  const canonical = `/buy/${network.slug}`;
  return {
    title: network.title,
    description: network.description,
    alternates: { canonical },
    openGraph: {
      title: `${network.title} | DataGHmart`,
      description: network.description,
      url: canonical,
      images: [{ url: "/logo.png", width: 512, height: 512, alt: "DataGHmart logo" }],
    },
  };
}

export default async function NetworkBuyPage({ params }: { params: Promise<{ network: string }> }) {
  const { network: slug } = await params;
  const network = getNetworkLandingPage(slug);
  if (!network) notFound();

  const catalogue = await getStorefrontCatalogue();
  const offers = catalogue
    .filter((product) => product.network === network.code)
    .sort((a, b) => a.capacityGb - b.capacityGb || a.priceMinor - b.priceMinor);
  const lowestPrice = offers.length ? Math.min(...offers.map((offer) => offer.priceMinor)) : null;

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <StoreChrome />
      <main className="flex-1">
        <section className="bg-brand-navy">
          <div className="mx-auto max-w-6xl px-4 py-10 sm:py-12">
            <nav aria-label="Breadcrumb" className="text-xs font-semibold text-brand-fog">
              <Link href="/" className="underline underline-offset-4">Home</Link>
              <span className="px-2" aria-hidden="true">/</span>
              <Link href="/buy" className="underline underline-offset-4">Buy data</Link>
              <span className="px-2" aria-hidden="true">/</span>
              <span aria-current="page">{network.name}</span>
            </nav>
            <p className="mt-6 chip border border-brand-gold/40 bg-brand-gold/10 text-brand-goldLight">Current storefront offers</p>
            <h1 className="mt-4 text-3xl font-extrabold text-white sm:text-4xl">{network.name} data bundles in Ghana</h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-brand-fog sm:text-base">
              Browse currently available {network.name} bundle sizes and prices in Ghana cedis. Choose the bundle that matches the recipient’s network; checkout checks the latest price and availability again before payment.
            </p>
            <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-xs font-semibold text-brand-fog">
              <span>{offers.length} {offers.length === 1 ? "bundle" : "bundles"} currently available</span>
              {lowestPrice !== null ? <span>Prices from {formatGHCFrom(lowestPrice)}</span> : null}
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-4 py-10" aria-labelledby="network-offers-title">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="section-eyebrow">Live storefront catalogue</p>
              <h2 id="network-offers-title" className="section-title mt-1">Available {network.name} bundle sizes and prices</h2>
            </div>
            <Link href="/buy" className="text-sm font-bold text-brand-goldHover underline underline-offset-4">Compare all networks</Link>
          </div>

          {offers.length ? (
            <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {offers.map((offer) => (
                <article key={offer.sku} className="card flex flex-col p-4 sm:p-5">
                  <p className="text-xs font-bold uppercase tracking-wide text-brand-muted">{network.name} data bundle</p>
                  <h3 className="mt-2 text-xl font-extrabold text-brand-navy">{offer.capacityGb}GB</h3>
                  <p className="mt-1 min-h-10 text-xs leading-relaxed text-brand-muted">{offer.displayName}</p>
                  <p className="mt-3 text-lg font-extrabold text-brand-navy">{formatGHC(offer.priceMinor)}</p>
                  {offer.originalPriceMinor && offer.originalPriceMinor > offer.priceMinor ? (
                    <p className="text-xs text-brand-muted"><span className="sr-only">Was </span><span className="line-through">{formatGHC(offer.originalPriceMinor)}</span></p>
                  ) : null}
                  <Link
                    href={`/buy?sku=${encodeURIComponent(offer.sku)}#choose-bundle`}
                    className="btn-gold btn-sm mt-4 w-full text-center"
                    aria-label={`Buy ${network.name} ${offer.capacityGb}GB data bundle for ${formatGHC(offer.priceMinor)}`}
                  >
                    Choose bundle
                  </Link>
                </article>
              ))}
            </div>
          ) : (
            <div className="mt-6 rounded-xl border border-brand-gold/50 bg-brand-goldLight/40 px-4 py-5 text-sm text-brand-navy">
              No {network.name} bundles are currently available. Please check back later or compare another network.
            </div>
          )}

          <div className="mt-8 grid gap-4 text-sm leading-relaxed text-brand-muted sm:grid-cols-2">
            <article className="card p-5">
              <h3 className="font-extrabold text-brand-navy">How to choose a bundle</h3>
              <p className="mt-2">Select the size and price that suit you, then enter the recipient number at checkout. Make sure the recipient uses {network.name} before continuing.</p>
            </article>
            <article className="card p-5">
              <h3 className="font-extrabold text-brand-navy">Price and availability</h3>
              <p className="mt-2">Prices shown are the current storefront prices. Availability can change, so the checkout checks the selected bundle again before you pay.</p>
            </article>
          </div>

          <nav aria-label="Other network bundle pages" className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
            <span className="text-brand-muted">Browse another network:</span>
            <Link href="/buy/mtn" className="text-brand-goldHover underline underline-offset-4">MTN</Link>
            <Link href="/buy/telecel" className="text-brand-goldHover underline underline-offset-4">Telecel</Link>
            <Link href="/buy/airteltigo" className="text-brand-goldHover underline underline-offset-4">AirtelTigo</Link>
          </nav>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
