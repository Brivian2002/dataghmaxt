import Link from "next/link";
import { fetchMashupPackages, getStorefrontCatalogue } from "@/lib/current-store";
import { BRAND } from "@/lib/brand";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { StoreChrome } from "@/components/store-chrome";
import { BundleTabs } from "@/components/bundle-tabs";
import { SectionHead } from "@/components/ui";
import { getActivePromoPosts, accentClasses } from "@/lib/promo";
import { formatGHCFrom } from "@/lib/money";
import { DeliveryTrackerPanel } from "@/components/delivery-tracker-panel";
import { ConnectivityHero } from "@/components/connectivity-hero";
import { fetchMarketplaceItems } from "@/lib/marketplace";
import { MarketplaceSection } from "@/components/marketplace-section";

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
  const [products, mashupPackages, promoPosts, marketplaceItems] = await Promise.all([getStorefrontCatalogue(), fetchMashupPackages(), getActivePromoPosts(), fetchMarketplaceItems("main")]);
  const bundles = products.map((p) => ({ sku: p.sku, network: p.network, capacityGb: p.capacityGb, displayName: p.displayName, priceMinor: p.priceMinor, originalPriceMinor: p.originalPriceMinor, isOnSale: p.isOnSale }));
  const ads = promoPosts.filter((p) => p.kind === "ad").slice(0, 3);
  const cheapest = products.length ? Math.min(...products.map((p) => p.priceMinor)) : 0;

  return <div className="flex min-h-screen flex-col"><SiteHeader /><StoreChrome /><main className="flex-1">
    <ConnectivityHero />
    <section className="mx-auto max-w-6xl px-4 pt-6"><DeliveryTrackerPanel compact /></section>
    <section className="mx-auto max-w-6xl px-4 pt-8"><div className="flex flex-col gap-4 rounded-2xl border border-brand-gold/30 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-6"><div><p className="text-sm font-extrabold text-brand-navy">New to buying data for a number?</p><p className="mt-1 text-sm leading-relaxed text-brand-muted">For a new or unfamiliar number, start with a small 1GB bundle to confirm the recipient line and delivery before placing larger orders.</p></div><Link href="/buy" className="btn-outline shrink-0">Start with 1GB</Link></div></section>

    <section className="mx-auto max-w-6xl px-4 py-10"><SectionHead eyebrow="All networks" title="Choose your network" sub="Live Ghana network offers, clearly priced and ready for secure checkout." center /><div className="mt-6 grid gap-3 md:grid-cols-3">{[{ key: "MTN", label: "MTN", ring: "border-l-[#FFCC00]", chip: "bg-[#FFCC00] text-black" }, { key: "TELECEL", label: "Telecel", ring: "border-l-[#E60000]", chip: "bg-[#E60000] text-white" }, { key: "AIRTELTIGO", label: "AirtelTigo", ring: "border-l-[#0066B3]", chip: "bg-[#0066B3] text-white" }].map((n) => { const list = bundles.filter((b) => b.network === n.key); const min = list.length ? Math.min(...list.map((b) => b.priceMinor)) : 0; return <div key={n.key} className={`card flex items-center justify-between gap-3 border-l-4 ${n.ring} p-4`}><div className="min-w-0"><span className={`chip ${n.chip}`}>{n.label}</span><p className="mt-1 truncate text-xs text-brand-muted">Live bundle offers</p></div><div className="text-right"><p className="text-xl font-extrabold text-brand-navy">{list.length} <span className="text-base font-bold text-brand-muted">bundles</span></p><p className="text-xs text-brand-muted">from <span className="font-bold text-brand-goldHover">{list.length ? formatGHCFrom(min) : "—"}</span></p></div><Link href={`/buy?network=${n.key}`} className="btn-outline btn-sm shrink-0">View</Link></div>; })}</div></section>

    <section id="bundles" className="bg-white py-14"><div className="mx-auto max-w-6xl px-4"><SectionHead eyebrow="Data bundles available" title="Pick your bundle" sub="Select a network, compare sizes and checkout with confidence." center />{bundles.length === 0 && !mashupPackages.length ? <p className="mt-10 text-center text-sm text-brand-muted">Our bundle catalogue is syncing right now. Please check back shortly.</p> : <div className="mt-10"><BundleTabs bundles={bundles} mashupPackages={mashupPackages} /></div>}</div></section>
    <MarketplaceSection items={marketplaceItems} />

    {ads.length ? <section className="mx-auto max-w-6xl px-4 py-10"><SectionHead eyebrow="Promotions" title="Featured offers & news" center /><div className="mt-8 grid gap-5 md:grid-cols-3">{ads.map((ad) => { const tone = accentClasses(ad.accent); return <article key={ad.id} className={`overflow-hidden rounded-2xl border shadow-card ${tone.card}`}>{ad.imageUrl ? <img src={ad.imageUrl} alt={ad.title} className="h-36 w-full object-cover" loading="lazy" /> : null}<div className="p-6"><span className="chip bg-white/25 text-current">{ad.title}</span><p className="mt-3 text-sm leading-relaxed opacity-90">{ad.message}</p><div className="mt-4">{ad.ctaUrl && ad.ctaLabel ? <Link href={ad.ctaUrl.startsWith("/") ? ad.ctaUrl : "/buy"} className={tone.button}>{ad.ctaLabel}</Link> : <Link href="/buy" className={tone.button}>Browse bundles</Link>}</div></div></article>; })}</div></section> : null}

    <section className="mx-auto max-w-6xl px-4 py-14"><SectionHead eyebrow="How to buy" title="Four steps, under a minute" center /><div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{STEPS.map((s) => <div key={s.n} className="card p-6"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-brand-yellow to-brand-gold text-base font-extrabold text-white shadow-pop">{s.n}</span><p className="mt-4 font-bold text-brand-navy">{s.title}</p><p className="mt-2 text-sm leading-relaxed text-brand-muted">{s.text}</p></div>)}</div></section>

    <section id="about" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-12"><div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]"><div className="dark-panel p-8"><p className="section-eyebrow text-brand-goldLight">About DataGHmart</p><h2 className="mt-2 text-3xl font-extrabold text-white">Connectivity should feel simple.</h2><p className="mt-4 text-sm leading-relaxed text-brand-fog">We make it easier for people and businesses across Ghana to find the right data bundle, pay securely and follow delivery from one clear place.</p><Link href="/about" className="btn-gold mt-6">Read our story</Link></div><div id="faq" className="scroll-mt-24"><p className="section-eyebrow">FAQ</p><h2 className="mt-2 text-2xl font-extrabold text-brand-navy">Questions, answered.</h2><div className="mt-4 grid gap-3">{FAQS.map(([q, a]) => <details key={q} className="card group p-4"><summary className="cursor-pointer list-none font-bold text-brand-navy">{q}<span className="float-right text-brand-gold">+</span></summary><p className="mt-3 max-w-2xl text-sm leading-relaxed text-brand-muted">{a}</p></details>)}</div></div></div></section>

    <section id="contact" className="mx-auto max-w-6xl scroll-mt-24 px-4 pb-6"><div className="flex flex-col items-start justify-between gap-5 rounded-3xl bg-brand-gold p-7 sm:flex-row sm:items-center sm:p-9"><div><p className="text-xs font-black uppercase tracking-[0.18em] text-brand-navy/70">Contact us</p><h2 className="mt-1 text-2xl font-black text-brand-navy">Need a hand with your order?</h2><p className="mt-2 text-sm font-semibold text-brand-navy/75">We are one WhatsApp message or call away.</p></div><div className="flex flex-wrap gap-3"><a href={`${BRAND.whatsappChatUrl}&text=${encodeURIComponent("Hello DataGHmart, I need help with an order.")}`} target="_blank" rel="noreferrer" className="btn-navy">Chat on WhatsApp</a><a href={`tel:${BRAND.supportPhone}`} className="connectivity-secondary">Call support</a></div></div></section>

    <section className="mx-auto max-w-6xl px-4 pb-4"><div className="dark-panel overflow-hidden"><div className="grid items-center gap-6 p-8 md:grid-cols-[1fr_auto] md:p-10"><div><p className="section-eyebrow text-brand-goldLight">For agents & resellers</p><h2 className="mt-2 text-3xl font-extrabold text-white">{BRAND.resellerHook}</h2><p className="mt-3 max-w-xl text-sm leading-relaxed text-brand-fog">Get your own branded storefront, dashboard, customer orders and platform-calculated earnings while we handle delivery infrastructure.</p></div><div className="flex flex-col gap-3 md:flex-row"><Link href="/resellers" className="btn-gold">Become a reseller</Link><Link href="/login" className="btn-on-dark">Reseller sign in</Link></div></div></div></section>
  </main><SiteFooter /></div>;
}
