import Link from "next/link";
import { fetchMashupPackages, getStorefrontCatalogue } from "@/lib/current-store";
import { BRAND } from "@/lib/brand";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { BundleTabs } from "@/components/bundle-tabs";
import { SectionHead } from "@/components/ui";
import { StorefrontNotices } from "@/components/storefront-notices";

const STEPS = [
  { n: 1, title: "Select your network", text: "Choose MTN, Telecel or AirtelTigo — the same familiar Ghanaian networks." },
  { n: 2, title: "Choose your bundle", text: "Pick from the sizes currently available in the live price flyer." },
  { n: 3, title: "Enter recipient number", text: "We check the Ghana number format and compare recognized line networks with the bundle you selected." },
  { n: 4, title: "Pay securely", text: "Your selected price is checked again before continuing to hosted checkout." },
];

export const dynamic = "force-dynamic";

export default async function HomePage() {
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
  const promoCount = products.filter((p) => p.isOnSale).length;

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <StorefrontNotices promoCount={promoCount} cheapestPrice={cheapest ? (cheapest / 100).toFixed(2) : null} />

      <main className="flex-1">
        {/* Branded banner replaces the oversized logo with live storefront information. */}
        <section className="relative isolate overflow-hidden bg-gradient-to-br from-[#14283d] via-[#173f57] to-[#087d70]">
          <div aria-hidden="true" className="absolute -right-16 -top-24 h-80 w-80 rounded-full bg-brand-gold/20 blur-3xl" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-8 px-4 py-14 md:grid-cols-[1.15fr_0.85fr] md:py-20">
            <div>
              <p className="chip border border-white/20 bg-white/10 text-white">{BRAND.heroBadge}</p>
              <h1 className="mt-4 text-4xl font-extrabold leading-tight text-white sm:text-5xl">
                {BRAND.heroTitle}
              </h1>
              <p className="mt-4 max-w-lg text-base font-medium text-white/80">{BRAND.heroSubtitle}</p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link href="/buy" className="btn-gold px-7 py-3 text-base">Buy Data Now →</Link>
                <a href="https://www.cheapdata.shop/shop/brivian-ltd/orders/search" className="btn-on-dark">Track order</a>
              </div>
              <div className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-white/80">
                <span>Secure hosted checkout</span>
                <span>{BRAND.deliveryPromise}</span>
                <span>Non-expiry bundles</span>
              </div>
            </div>
            <div className="rounded-3xl border border-white/20 bg-white/10 p-6 text-white shadow-2xl backdrop-blur-md sm:p-8">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-goldLight">Live price flyer</p>
              <p className="mt-3 text-3xl font-extrabold">{products.length ? `${products.length} bundles` : "Live offers"}</p>
              <p className="mt-2 text-sm text-white/75">Current sizes and prices load from the CheapData customer shop each time this page is requested.</p>
              <div className="mt-6 flex items-end justify-between gap-4 border-t border-white/15 pt-5">
                <div>
                  <p className="text-xs text-white/65">Offers from</p>
                  <p className="mt-1 text-3xl font-extrabold text-brand-goldLight">{cheapest ? `GH₵ ${(cheapest / 100).toFixed(2)}` : "Check live prices"}</p>
                </div>
                <span className="rounded-full bg-emerald-300/15 px-3 py-1.5 text-xs font-bold text-emerald-100">Live catalogue</span>
              </div>
            </div>
          </div>
        </section>

        {/* Promo strip */}
        <section className="border-y border-brand-gold/30 bg-brand-goldLight/60">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
            <p className="text-sm font-bold text-brand-navy">🔔 {BRAND.communityLine} — reseller deals every week</p>
            <a href="https://www.cheapdata.shop/shop/brivian-ltd/join" target="_blank" rel="noopener noreferrer" className="text-sm font-bold text-brand-goldHover underline underline-offset-4 hover:text-brand-navy">
              Create a free account →
            </a>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pt-8">
          <div className="flex flex-col gap-4 rounded-2xl border border-brand-gold/30 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div>
              <p className="text-sm font-extrabold text-brand-navy">Verify an MTN line before you buy</p>
              <p className="mt-1 text-sm leading-relaxed text-brand-muted">For a new or unfamiliar MTN number, verify the bundle and recipient details on the current customer shop. If you have never bought data for that number, we recommend starting with 1GB.</p>
            </div>
            <a href="https://www.cheapdata.shop/shop/brivian-ltd/products" target="_blank" rel="noopener noreferrer" className="btn-outline shrink-0">Open customer shop ↗</a>
          </div>
        </section>

        {/* Networks */}
        <section className="mx-auto max-w-6xl px-4 py-14">
          <SectionHead eyebrow="All networks" title="Choose your network" sub="Customer-facing Ghanaian networks with per-store availability checked live before dispatch." center />
          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {[
              { key: "MTN", label: "MTN", ring: "border-t-[#FFCC00]", chip: "bg-[#FFCC00] text-black", sub: "YELLO upstream offers" },
              { key: "TELECEL", label: "Telecel", ring: "border-t-[#E60000]", chip: "bg-[#E60000] text-white", sub: "TELECEL upstream offers" },
              { key: "AIRTELTIGO", label: "AirtelTigo", ring: "border-t-[#0066B3]", chip: "bg-[#0066B3] text-white", sub: "AT_PREMIUM upstream offers" },
            ].map((n) => {
              const list = bundles.filter((b) => b.network === n.key);
              const min = list.length ? Math.min(...list.map((b) => b.priceMinor)) : 0;
              return (
                <div key={n.key} className={`card border-t-4 ${n.ring} p-6`}>
                  <span className={`chip ${n.chip}`}>{n.label}</span>
                  <p className="mt-3 text-sm text-brand-muted">{n.sub}</p>
                  <p className="mt-4 text-3xl font-extrabold text-brand-navy">
                    {list.length} <span className="text-base font-bold text-brand-muted">bundles</span>
                  </p>
                  <p className="mt-1 text-sm text-brand-muted">
                    from{" "}
                    <span className="font-bold text-brand-goldHover">
                      {list.length ? `${(min / 100).toFixed(2)} GH₵` : "—"}
                    </span>
                  </p>
                  <Link href={`/buy?network=${n.key}`} className="btn-outline btn-sm mt-5 w-full">View {n.label} bundles</Link>
                </div>
              );
            })}
          </div>
        </section>

        {/* Bundles */}
        <section className="bg-white py-14">
          <div className="mx-auto max-w-6xl px-4">
            <SectionHead eyebrow="Data bundles available" title="Live gig-price flyer" sub="Bundle sizes and prices below are populated from the current store feed—not a copied static price list. Checkout rechecks the selected live price before payment." center />
            {bundles.length === 0 && !mashupPackages.length ? (
              <p className="mt-10 text-center text-sm text-brand-muted">
                Our bundle catalogue is syncing from our supplier stores right now. Please check back shortly.
              </p>
            ) : (
              <div className="mt-10">
                <BundleTabs bundles={bundles} mashupPackages={mashupPackages} />
              </div>
            )}
          </div>
        </section>

        {/* How to buy */}
        <section className="mx-auto max-w-6xl px-4 py-14">
          <SectionHead eyebrow="How to buy" title="Four steps, under a minute" center />
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((s) => (
              <div key={s.n} className="card p-6">
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-brand-yellow to-brand-gold text-base font-extrabold text-white shadow-pop">{s.n}</span>
                <p className="mt-4 font-bold text-brand-navy">{s.title}</p>
                <p className="mt-2 text-sm leading-relaxed text-brand-muted">{s.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Reseller CTA */}
        <section className="mx-auto max-w-6xl px-4 pb-4">
          <div className="dark-panel overflow-hidden">
            <div className="grid items-center gap-6 p-8 md:grid-cols-[1fr_auto] md:p-10">
              <div>
                <p className="section-eyebrow text-brand-goldLight">For agents &amp; resellers</p>
                <h2 className="mt-2 text-3xl font-extrabold text-white">{BRAND.resellerHook}</h2>
                <p className="mt-3 max-w-xl text-sm leading-relaxed text-brand-fog">
                  Join thousands of resellers earning on every bundle. You get your own dashboard with customers,
                  orders and platform-calculated earnings — we handle suppliers, delivery and payment reconciliation.
                </p>
              </div>
              <div className="flex flex-col gap-3 md:flex-row">
                <a href="https://www.cheapdata.shop/shop/brivian-ltd/join" target="_blank" rel="noopener noreferrer" className="btn-gold">Become a reseller</a>
                <a href="https://www.cheapdata.shop/shop/brivian-ltd/agent-login" target="_blank" rel="noopener noreferrer" className="btn-on-dark">Reseller sign in</a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
