import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { StoreChrome } from "@/components/store-chrome";
import { SectionHead } from "@/components/ui";
import { DeliveryTrackerPanel } from "@/components/delivery-tracker-panel";
import { ConnectivityHero } from "@/components/connectivity-hero";
import { BundleTabs } from "@/components/bundle-tabs";
import { fetchMashupPackages, getStorefrontCatalogue } from "@/lib/current-store";

const STEPS = [
  { n: 1, title: "Select your network", text: "Choose MTN, Telecel or AirtelTigo — the same familiar Ghanaian networks." },
  { n: 2, title: "Choose your bundle", text: "Pick from the sizes currently available in the live catalogue." },
  { n: 3, title: "Enter recipient number", text: "We check the Ghana number format and validate the recipient before payment." },
  { n: 4, title: "Pay securely", text: "Your selected price is checked again before continuing to hosted checkout." },
];
const FAQS = [
  ["How quickly is data delivered?", "Most orders begin within minutes, but delivery can take longer when a network or supplier is busy. Use your tracking reference for live progress."],
  ["Do the bundles expire?", "The regular data bundles shown here are non-expiry offers. Any package-specific validity is shown before checkout."],
  ["Can I buy for someone else?", "Yes. Enter the recipient's Ghana number carefully. We verify the number and show first-time guidance before payment."],
  ["How do I get help?", `Chat with us on WhatsApp at ${BRAND.whatsapp} or call ${BRAND.supportPhone}. Include your order reference for faster support.`],
];

export const dynamic = "force-dynamic";
export const metadata = { alternates: { canonical: "/" } };

export default async function HomePage() {
  const [products, mashupPackages] = await Promise.all([getStorefrontCatalogue(), fetchMashupPackages()]);
  const bundles = products.map((product) => ({
    sku: product.sku,
    network: product.network,
    capacityGb: product.capacityGb,
    displayName: product.displayName,
    priceMinor: product.priceMinor,
    originalPriceMinor: product.originalPriceMinor,
  }));

  return <div className="flex min-h-screen flex-col"><SiteHeader /><StoreChrome /><main className="flex-1">
    <ConnectivityHero />
    <section id="bundles" className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
      <SectionHead eyebrow="Shop data" title="Choose your network and bundle" sub="Browse live MTN, Telecel, AirtelTigo and MTN MashUp offers, with current prices shown upfront." center />
      <div className="mt-8">
        {bundles.length || mashupPackages.length ? <BundleTabs bundles={bundles} mashupPackages={mashupPackages} /> : (
          <div className="rounded-2xl border border-brand-gold/40 bg-brand-goldLight/40 p-5 text-center text-sm text-brand-navy">
            Our bundle catalogue is syncing from supplier stores. Please check back shortly or <Link href="/buy" className="font-bold underline">open the full buying page</Link>.
          </div>
        )}
      </div>
      <div className="mt-6 text-center"><Link href="/buy" className="btn-outline">Open full buying flow →</Link></div>
    </section>
    <section className="mx-auto max-w-6xl px-4 pt-6"><DeliveryTrackerPanel compact /></section>
    <section className="mx-auto max-w-6xl px-4 pt-8"><div className="flex flex-col gap-4 rounded-2xl border border-brand-gold/30 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6"><div><p className="text-sm font-extrabold text-brand-navy">New to buying data for a number?</p><p className="mt-1 text-sm leading-relaxed text-brand-muted">For a new or unfamiliar number, start with a small 1GB bundle to confirm the recipient line and delivery before placing larger orders.</p></div><Link href="/buy" className="btn-outline shrink-0">Start with 1GB</Link></div></section>

    <section className="mx-auto max-w-6xl px-4 py-10"><SectionHead eyebrow="Shop DataGHmart" title="Browse a dedicated storefront section" sub="Choose data bundles or explore community product listings on their own pages." center /><div className="mt-6 grid gap-4 sm:grid-cols-2"><Link href="/buy" className="card group flex flex-col justify-between gap-5 p-6 transition hover:-translate-y-1 hover:shadow-pop"><div><span className="chip bg-brand-gold/15 text-brand-goldHover">Data bundles</span><h2 className="mt-3 text-xl font-extrabold text-brand-navy">Browse network offers</h2><p className="mt-2 text-sm leading-relaxed text-brand-muted">Compare available bundles and MashUp offers, then continue to secure checkout.</p></div><span className="text-sm font-bold text-brand-navy group-hover:text-brand-goldHover">View bundles →</span></Link><Link href="/marketplace" className="card group flex flex-col justify-between gap-5 p-6 transition hover:-translate-y-1 hover:shadow-pop"><div><span className="chip bg-brand-mist text-brand-navy">Marketplace</span><h2 className="mt-3 text-xl font-extrabold text-brand-navy">Explore community listings</h2><p className="mt-2 text-sm leading-relaxed text-brand-muted">Browse individual products from the DataGHmart marketplace.</p></div><span className="text-sm font-bold text-brand-navy group-hover:text-brand-goldHover">Open marketplace →</span></Link></div></section>


    <section className="mx-auto max-w-6xl px-4 py-14"><SectionHead eyebrow="How to buy" title="Four steps, under a minute" center /><div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{STEPS.map((s) => <div key={s.n} className="card p-6"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-brand-yellow to-brand-gold text-base font-extrabold text-white shadow-pop">{s.n}</span><p className="mt-4 font-bold text-brand-navy">{s.title}</p><p className="mt-2 text-sm leading-relaxed text-brand-muted">{s.text}</p></div>)}</div></section>

    <section id="about" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-12"><div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]"><div className="dark-panel p-8"><p className="section-eyebrow text-brand-goldLight">About DataGHmart</p><h2 className="mt-2 text-3xl font-extrabold text-white">Connectivity should feel simple.</h2><p className="mt-4 text-sm leading-relaxed text-brand-fog">We make it easier for people and businesses across Ghana to find the right data bundle, pay securely and follow delivery from one clear place.</p><Link href="/about" className="btn-gold mt-6">Read our story</Link></div><div id="faq" className="scroll-mt-24"><p className="section-eyebrow">FAQ</p><h2 className="mt-2 text-2xl font-extrabold text-brand-navy">Questions, answered.</h2><div className="mt-4 grid gap-3">{FAQS.map(([q, a]) => <details key={q} className="card group p-4"><summary className="cursor-pointer list-none font-bold text-brand-navy">{q}<span className="float-right text-brand-gold">+</span></summary><p className="mt-3 max-w-2xl text-sm leading-relaxed text-brand-muted">{a}</p></details>)}</div></div></div></section>

    <section id="contact" className="mx-auto max-w-6xl scroll-mt-24 px-4 pb-6"><div className="flex flex-col items-start justify-between gap-5 rounded-3xl bg-brand-gold p-7 sm:flex-row sm:items-center sm:p-9"><div><p className="text-xs font-black uppercase tracking-[0.18em] text-brand-navy/70">Contact us</p><h2 className="mt-1 text-2xl font-black text-brand-navy">Need a hand with your order?</h2><p className="mt-2 text-sm font-semibold text-brand-navy/75">We are one WhatsApp message or call away.</p></div><div className="flex flex-wrap gap-3"><a href={`${BRAND.whatsappChatUrl}&text=${encodeURIComponent("Hello DataGHmart, I need help with an order.")}`} target="_blank" rel="noreferrer" className="btn-navy">Chat on WhatsApp</a><a href={`tel:${BRAND.supportPhone}`} className="connectivity-secondary">Call support</a></div></div></section>

    <section className="mx-auto max-w-6xl px-4 pb-4"><div className="dark-panel overflow-hidden"><div className="grid items-center gap-6 p-8 md:grid-cols-[1fr_auto] md:p-10"><div><p className="section-eyebrow text-brand-goldLight">For agents & resellers</p><h2 className="mt-2 text-3xl font-extrabold text-white">{BRAND.resellerHook}</h2><p className="mt-3 max-w-xl text-sm leading-relaxed text-brand-fog">Get your own branded storefront, dashboard, customer orders and platform-calculated earnings while we handle delivery infrastructure.</p></div><div className="flex flex-col gap-3 md:flex-row"><Link href="/resellers" className="btn-gold">Become a reseller</Link><Link href="/login" className="btn-on-dark">Reseller sign in</Link></div></div></div></section>
  </main><SiteFooter /></div>;
}
