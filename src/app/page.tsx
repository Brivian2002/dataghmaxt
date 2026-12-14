import Link from "next/link";
import { db } from "@/lib/db";
import { BRAND } from "@/lib/brand";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { BundleTabs } from "@/components/bundle-tabs";
import { SectionHead } from "@/components/ui";

const STEPS = [
  { n: 1, title: "Select your network", text: "Choose MTN, Telecel or AirtelTigo — the same familiar Ghanaian networks." },
  { n: 2, title: "Choose your bundle", text: "Pick a size from 1GB to 20GB with clear, fixed prices. No expiry on any bundle." },
  { n: 3, title: "Enter recipient number", text: "We validate the Ghana phone number and check it matches the network you picked." },
  { n: 4, title: "Pay by card, securely", text: "Hosted Visa checkout. We never see or store your card details." },
];

export default async function HomePage() {
  const products = await db.product.findMany({
    where: { isActive: true, supplierProducts: { some: { availability: "available", supplier: { enabled: true } } } },
    orderBy: { sortOrder: "asc" },
  });
  const bundles = products.map((p) => ({
    sku: p.sku,
    network: p.network,
    capacityGb: p.capacityGb,
    displayName: p.displayName,
    priceMinor: p.sellingPriceMinor,
  }));
  const cheapest = products.length ? Math.min(...products.map((p) => p.sellingPriceMinor)) : 0;

  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      <main className="flex-1">
        {/* Hero - golden gradient banner (DataMart-inspired) */}
        <section className="gradient-gold">
          <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-16 md:grid-cols-2 md:py-20">
            <div>
              <p className="chip bg-brand-navy text-white">🟡 {BRAND.heroBadge}</p>
              <h1 className="mt-4 text-4xl font-extrabold leading-tight text-brand-navy sm:text-5xl">
                {BRAND.heroTitle}
              </h1>
              <p className="mt-4 max-w-lg text-base font-medium text-brand-navy/80">{BRAND.heroSubtitle}</p>
              <div className="mt-7 flex flex-wrap items-center gap-3">
                <Link href="/buy" className="btn-navy px-7 py-3 text-base">Buy Data Now →</Link>
                <Link href="/track" className="btn-on-dark">Track Order</Link>
              </div>
              <div className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold text-brand-navy/80">
                <span>🔒 Secure Visa checkout</span>
                <span>⚡ {BRAND.deliveryPromise}</span>
                <span>♾️ Non-expiry bundles</span>
              </div>
            </div>
            <div className="relative hidden justify-center md:flex">
              <div className="absolute inset-0 mx-auto h-64 w-64 rounded-full bg-white/20 blur-2xl" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.jpg" alt="DataGHmart" className="relative h-72 w-72 rounded-full bg-white object-cover shadow-card ring-8 ring-white/30" />
            </div>
          </div>
        </section>

        {/* Promo strip */}
        <section className="border-y border-brand-gold/30 bg-brand-goldLight/60">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
            <p className="text-sm font-bold text-brand-navy">🔔 {BRAND.communityLine} — reseller deals every week</p>
            <Link href="/register" className="text-sm font-bold text-brand-goldHover underline underline-offset-4 hover:text-brand-navy">
              Create a free account →
            </Link>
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
            <SectionHead eyebrow="Data bundles available" title="Best prices, updated live" sub="Every bundle is quoted from our supplier stores before payment - the price you see is the price you pay." center />
            {bundles.length === 0 ? (
              <p className="mt-10 text-center text-sm text-brand-muted">
                Our bundle catalogue is syncing from our supplier stores right now. Please check back shortly.
              </p>
            ) : (
              <div className="mt-10">
                <BundleTabs bundles={bundles} />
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
                <Link href="/register" className="btn-gold">Become a reseller</Link>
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
