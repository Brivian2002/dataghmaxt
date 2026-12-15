import Link from "next/link";
import { fetchMashupPackages, getStorefrontCatalogue } from "@/lib/current-store";
import { BRAND } from "@/lib/brand";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { StoreChrome } from "@/components/store-chrome";
import { BundleTabs } from "@/components/bundle-tabs";
import { SectionHead } from "@/components/ui";
import { getActivePromoPosts, accentClasses } from "@/lib/promo";
import { formatGHCFrom } from "@/lib/money";

const STEPS = [
  { n: 1, title: "Select your network", text: "Choose MTN, Telecel or AirtelTigo — the same familiar Ghanaian networks." },
  { n: 2, title: "Choose your bundle", text: "Pick from the sizes currently available in the live price flyer." },
  { n: 3, title: "Enter recipient number", text: "We check the Ghana number format and compare recognized line networks with the bundle you selected." },
  { n: 4, title: "Pay securely", text: "Your selected price is checked again before continuing to hosted checkout." },
];

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [products, mashupPackages, promoPosts] = await Promise.all([
    getStorefrontCatalogue(),
    fetchMashupPackages(),
    getActivePromoPosts(),
  ]);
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
  const ads = promoPosts.filter((p) => p.kind === "ad").slice(0, 3);

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <StoreChrome />

      <main className="flex-1">
        {/* Hero - branded banner with the campaign image and live storefront data */}
        <section className="relative isolate overflow-hidden bg-gradient-to-br from-[#14283d] via-[#173f57] to-[#087d70]">
          <div aria-hidden="true" className="absolute -right-16 -top-24 h-80 w-80 rounded-full bg-brand-gold/20 blur-3xl" />
          <div aria-hidden="true" className="absolute -left-24 bottom-0 h-72 w-72 rounded-full bg-brand-gold/10 blur-3xl" />
          <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 md:grid-cols-[1.05fr_0.95fr] md:py-20">
            <div>
              <p className="chip border border-white/20 bg-white/10 text-white">{BRAND.heroBadge}</p>
              <h1 className="mt-4 text-4xl font-extrabold leading-tight text-white sm:text-5xl">
                {BRAND.heroTitle}
              </h1>
              <p className="mt-4 max-w-lg text-base font-medium text-white/80">{BRAND.heroSubtitle}</p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link href="/buy" className="btn-gold px-7 py-3.5 text-base">
                  Buy Data Now
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                </Link>
                <Link href="/track" className="btn-on-dark px-6 py-3.5 text-base">Track order</Link>
              </div>
              <div className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-white/80">
                <span>Secure hosted checkout</span>
                <span>{BRAND.deliveryPromise}</span>
                <span>Non-expiry bundles</span>
              </div>
            </div>
            <div className="relative">
              <div className="overflow-hidden rounded-3xl border border-white/25 shadow-2xl ring-1 ring-brand-gold/50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={BRAND.heroImageUrl}
                  alt="Affordable MTN, Telecel and AirtelTigo data bundles delivered across Ghana"
                  className="h-60 w-full object-cover sm:h-72 md:h-80"
                  loading="eager"
                />
              </div>
              {cheapest ? (
                <div className="absolute -bottom-5 left-4 flex items-center gap-3 rounded-2xl border border-brand-gold/50 bg-white px-4 py-3 shadow-pop sm:left-6">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-gold/15 text-brand-goldHover">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H13L13 2Z" /></svg>
                  </span>
                  <span>
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-brand-muted">Offers from</span>
                    <span className="block text-lg font-extrabold leading-tight text-brand-navy">{formatGHCFrom(cheapest)}</span>
                  </span>
                </div>
              ) : null}
              <span className="absolute right-4 top-4 rounded-full bg-brand-navy/80 px-3 py-1.5 text-[11px] font-bold text-brand-goldLight backdrop-blur">
                Live catalogue
              </span>
            </div>
          </div>
        </section>

        {/* Live flyer strip */}
        <section className="mx-auto max-w-6xl px-4 pt-10">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="card flex items-center gap-4 p-5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-gold/15 text-brand-goldHover">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z" /></svg>
              </span>
              <div>
                <p className="text-xl font-extrabold text-brand-navy">{products.length || "Live"} bundles</p>
                <p className="text-xs font-semibold text-brand-muted">Across MTN, Telecel and AirtelTigo</p>
              </div>
            </div>
            <div className="card flex items-center gap-4 p-5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-gold/15 text-brand-goldHover">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
              </span>
              <div>
                <p className="text-xl font-extrabold text-brand-navy">{cheapest ? formatGHCFrom(cheapest) : "Check live prices"}</p>
                <p className="text-xs font-semibold text-brand-muted">Cheapest live offer right now</p>
              </div>
            </div>
            <div className="card flex items-center gap-4 p-5">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-gold/15 text-brand-goldHover">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 4v5h5M20 20v-5h-5" /><path d="M4 9a8 8 0 0114-3.5L20 9M20 15a8 8 0 01-14 3.5L4 15" /></svg>
              </span>
              <div>
                <p className="text-xl font-extrabold text-brand-navy">Every page load</p>
                <p className="text-xs font-semibold text-brand-muted">Prices refresh from our supplier stores</p>
              </div>
            </div>
          </div>
        </section>

        {/* Promo strip */}
        <section className="mt-10 border-y border-brand-gold/30 bg-brand-goldLight/60">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
            <p className="text-sm font-bold text-brand-navy">{BRAND.communityLine} — reseller deals every week</p>
            <Link href="/register" className="text-sm font-bold text-brand-goldHover underline underline-offset-4 hover:text-brand-navy">
              Create a free account
            </Link>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pt-8">
          <div className="flex flex-col gap-4 rounded-2xl border border-brand-gold/30 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div>
              <p className="text-sm font-extrabold text-brand-navy">New to buying data for a number?</p>
              <p className="mt-1 text-sm leading-relaxed text-brand-muted">For a new or unfamiliar number, start with a small 1GB bundle to confirm the recipient line and delivery before placing larger orders. Every order gets a live-tracking reference.</p>
            </div>
            <Link href="/buy" className="btn-outline shrink-0">Start with 1GB</Link>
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
                      {list.length ? formatGHCFrom(min) : "—"}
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
            <SectionHead eyebrow="Data bundles available" title="Live gig-price flyer" sub="Bundle sizes and prices below refresh from our supplier stores — never a stale static list. Checkout rechecks the selected price before payment." center />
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

        {/* Admin-published product ads */}
        {ads.length ? (
          <section className="mx-auto max-w-6xl px-4 py-10">
            <SectionHead eyebrow="Promotions" title="Featured offers & news" center />
            <div className="mt-8 grid gap-5 md:grid-cols-3">
              {ads.map((ad) => {
                const tone = accentClasses(ad.accent);
                return (
                  <article key={ad.id} className={`overflow-hidden rounded-2xl border shadow-card ${tone.card}`}>
                    {ad.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={ad.imageUrl} alt={ad.title} className="h-36 w-full object-cover" loading="lazy" />
                    ) : null}
                    <div className="p-6">
                      <span className="chip bg-white/25 text-current">{ad.title}</span>
                      <p className="mt-3 text-sm leading-relaxed opacity-90">{ad.message}</p>
                      <div className="mt-4">
                        {ad.ctaUrl && ad.ctaLabel ? (
                          ad.ctaUrl.startsWith("/") ? (
                            <Link href={ad.ctaUrl} className={tone.button}>{ad.ctaLabel}</Link>
                          ) : (
                            <a href={ad.ctaUrl} target="_blank" rel="noopener noreferrer" className={tone.button}>{ad.ctaLabel}</a>
                          )
                        ) : (
                          <Link href="/buy" className={tone.button}>Browse bundles</Link>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ) : null}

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
                  Join thousands of resellers earning on every bundle. You get your own self-contained storefront on this
                  site, a dashboard with customers, orders and platform-calculated earnings — we handle suppliers,
                  delivery and payment reconciliation.
                </p>
              </div>
              <div className="flex flex-col gap-3 md:flex-row">
                <Link href="/resellers" className="btn-gold">Become a reseller</Link>
                <Link href="/login" className="btn-on-dark">Reseller sign in</Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
