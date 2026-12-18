import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { fetchMashupPackages, getStorefrontCatalogue } from "@/lib/current-store";
import { loadResellerPrices, applyResellerPrice } from "@/lib/storefront-pricing";
import { ResellerSiteFooter, ResellerStoreNav } from "@/components/storefront";
import { DeliveryTrackerPanel } from "@/components/delivery-tracker-panel";
import { ThemeToggle } from "@/components/theme-toggle";
import { BuyFlow } from "@/components/buy-flow";
import { ConnectivityHero } from "@/components/connectivity-hero";
import { formatGHC } from "@/lib/money";
import { NetworkDot } from "@/components/ui";

/**
 * Public reseller storefront - dataghmart.com/<username> (spec section 7).
 * White-label: the store's own name, logo, tagline and WhatsApp lead the page;
 * DataGHmart appears only as the underlying platform attribution. Prices honour
 * the agent's published ResellerPrice overrides, and every order started here
 * is permanently attributed to this reseller via the locked agent code.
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

function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "S";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

const HOW_IT_WORKS = [
  { title: "Pick your bundle", body: "Choose MTN, Telecel, AirtelTigo or an MTN MashUp combo." },
  { title: "Pay securely", body: "Card or mobile money on a hosted checkout. Card details are never stored here." },
  { title: "Data lands on the number", body: "Non-expiry bundles delivered to the recipient, usually within minutes." },
];

export default async function ResellerStorefrontPage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const store = await getStorefront(username);
  if (!store) notFound();

  const [products, mashupPackages, resellerPrices] = await Promise.all([
    getStorefrontCatalogue(),
    fetchMashupPackages(),
    loadResellerPrices(store.id),
  ]);
  // The agent's published prices win over the base catalogue price.
  const pricedProducts = products.map((p) => applyResellerPrice(p, resellerPrices));
  const storeName = store.storeName ?? `@${store.username}`;
  const waNumber = (store.storeWhatsApp ?? "").replace(/[^0-9]/g, "");
  const supportPhone = (store.storeSupportPhone ?? "").trim();
  const shareText = encodeURIComponent(`Buy affordable MTN, Telecel and AirtelTigo data bundles on ${storeName} - non-expiry, delivered fast:`);

  return (
    <div className="flex min-h-screen flex-col">
      {/* White-label storefront header: the store's own brand leads. */}
      <header className="sticky top-0 z-40 border-b border-brand-line/70 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
          <div className="flex items-center gap-3">
            <Link href={`/${store.username}`} aria-label={storeName} className="flex items-center gap-2.5">
              {store.storeLogoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- white-label logo from any https host
                <img src={store.storeLogoUrl} alt={`${storeName} logo`} className="h-9 w-9 rounded-xl object-cover" />
              ) : (
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-gold text-sm font-black text-brand-navy shadow-pop">{initialsOf(storeName)}</span>
              )}
              <span className="text-base font-extrabold tracking-tight text-brand-navy">{storeName}</span>
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link href="/track" className="hidden text-sm font-semibold text-brand-navy hover:text-brand-goldHover sm:inline-flex">Track order</Link>
            {waNumber ? (
              <a href={`https://wa.me/${waNumber}`} target="_blank" rel="noopener noreferrer" className="hidden rounded-xl border border-brand-line px-3 py-1.5 text-sm font-semibold text-brand-navy hover:border-brand-gold sm:inline-flex">WhatsApp</a>
            ) : null}
            <a href="#buy" className="btn-gold btn-sm">
              Buy Data Now
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
            </a>
          </div>
        </div>
        <div className="mx-auto max-w-6xl px-4 pb-3"><ResellerStoreNav username={store.username} active="store" /></div>
      </header>

      <main className="w-full flex-1">
        <ConnectivityHero
          storeName={storeName}
          tagline={store.storeTagline}
          about={store.storeAbout}
          logoUrl={store.storeLogoUrl}
          buyHref="#buy"
          trackHref="/track"
          supportHref={waNumber ? `https://wa.me/${waNumber}` : supportPhone ? `tel:${supportPhone}` : undefined}
          badge="Your store · Ghana data bundles"
        />

        <div className="mx-auto max-w-6xl px-4 pb-10">
        <section className="mt-5">
          <DeliveryTrackerPanel compact />
        </section>

        <section className="mt-6" aria-labelledby="store-bundles-title">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2"><div><p className="section-eyebrow">Data catalogue</p><h2 id="store-bundles-title" className="mt-1 text-xl font-extrabold text-brand-navy">Choose a bundle</h2></div><a href="#buy" className="text-xs font-bold text-brand-goldHover hover:underline">All bundle options ↓</a></div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {pricedProducts.map((product) => <Link key={product.sku} href={`/${store.username}?sku=${encodeURIComponent(product.sku)}#buy`} className="card group p-3 transition hover:-translate-y-0.5 hover:border-brand-gold hover:shadow-card sm:p-4">
              <div className="flex items-center justify-between gap-2"><NetworkDot network={product.network} /><span className="text-[10px] font-bold text-brand-muted">NO EXPIRY</span></div>
              <p className="mt-3 text-lg font-extrabold text-brand-navy sm:text-xl">{product.capacityGb}GB</p>
              <p className="mt-0.5 text-xs font-semibold text-brand-muted">{product.network}</p>
              <div className="mt-3 flex items-center justify-between gap-2"><span className="text-sm font-extrabold text-brand-goldHover">{formatGHC(product.priceMinor)}</span><span className="rounded-lg bg-brand-gold px-2 py-1 text-[10px] font-extrabold text-brand-navy">Buy</span></div>
            </Link>)}
          </div>
        </section>

        {waNumber ? <a href={`https://wa.me/${waNumber}?text=${encodeURIComponent(`Hello ${storeName}, I need help with an order.`)}`} target="_blank" rel="noopener noreferrer" className="fixed bottom-5 right-5 z-30 inline-flex items-center gap-2 rounded-full bg-[#25D366] px-4 py-3 text-xs font-extrabold text-white shadow-2xl transition-transform hover:scale-105" aria-label={`Chat ${storeName} on WhatsApp`}><span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/20">✆</span>Chat on WhatsApp</a> : null}

        {/* Buy flow - agent prices applied, MashUp selectable like a network */}
        <section id="buy" className="mt-12 scroll-mt-24">
          <p className="section-eyebrow">Shop bundles</p>
          <h2 className="mt-1 text-2xl font-extrabold text-brand-navy sm:text-3xl">Buy a data bundle from {storeName}</h2>
          <div className="underline-bar" />
          <div className="mt-8">
            <Suspense fallback={<p className="text-sm text-brand-muted">Loading bundles…</p>}>
              <BuyFlow
                products={pricedProducts.map((p) => ({
                  sku: p.sku,
                  network: p.network,
                  capacityGb: p.capacityGb,
                  displayName: p.displayName,
                  priceMinor: p.priceMinor,
                  originalPriceMinor: p.originalPriceMinor,
                }))}
                mashupPackages={mashupPackages}
                lockedResellerCode={store.code}
                lockedStoreName={storeName}
              />
            </Suspense>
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

        <section id="about" className="mt-14 scroll-mt-24">
          <div className="grid gap-6 lg:grid-cols-[1fr_1.15fr]">
            <div className="dark-panel p-7">
              <p className="section-eyebrow text-brand-goldLight">About {storeName}</p>
              <h2 className="mt-2 text-2xl font-extrabold text-white">A trusted local way to stay connected.</h2>
              <p className="mt-4 text-sm leading-relaxed text-brand-fog">{store.storeAbout || `${storeName} helps customers buy affordable MTN, Telecel and AirtelTigo bundles with secure payment and responsive support.`}</p>
              <div className="mt-5 flex flex-wrap gap-2 text-xs font-bold text-brand-fog"><span className="rounded-full bg-white/10 px-3 py-1.5">Non-expiry bundles</span><span className="rounded-full bg-white/10 px-3 py-1.5">Live tracking</span></div>
            </div>
            <div id="faq" className="scroll-mt-24">
              <p className="section-eyebrow">FAQ</p><h2 className="mt-2 text-2xl font-extrabold text-brand-navy">Questions before you buy?</h2>
              <div className="mt-4 grid gap-3">
                {[['How fast is delivery?', 'Most orders begin within minutes, though network conditions can extend delivery. Use your reference to track progress.'], ['Can I buy for another number?', 'Yes. Enter the recipient number carefully and we will validate it before payment.'], ['How do I contact this store?', `Use WhatsApp${waNumber ? ` at ${store.storeWhatsApp}` : ''}${supportPhone ? ` or call ${supportPhone}` : ''}.`]].map(([q, a]) => <details key={q} className="card p-4"><summary className="cursor-pointer list-none font-bold text-brand-navy">{q}<span className="float-right text-brand-gold">+</span></summary><p className="mt-3 text-sm leading-relaxed text-brand-muted">{a}</p></details>)}
              </div>
            </div>
          </div>
        </section>

        <section id="contact" className="mt-10 scroll-mt-24"><div className="flex flex-col items-start justify-between gap-5 rounded-3xl bg-brand-gold p-7 sm:flex-row sm:items-center"><div><p className="text-xs font-black uppercase tracking-[0.18em] text-brand-navy/70">Contact {storeName}</p><h2 className="mt-1 text-2xl font-black text-brand-navy">Need help with a bundle?</h2><p className="mt-2 text-sm font-semibold text-brand-navy/75">{supportPhone ? `Call ${supportPhone}` : 'Send us a WhatsApp message'} for fast order support.</p></div><div className="flex flex-wrap gap-3">{waNumber ? <a href={`https://wa.me/${waNumber}?text=${encodeURIComponent(`Hello ${storeName}, I need help with an order.`)}`} target="_blank" rel="noreferrer" className="btn-navy">WhatsApp</a> : null}{supportPhone ? <a href={`tel:${supportPhone}`} className="connectivity-secondary">Call now</a> : null}</div></div></section>

        {/* Simple reseller identity panel */}
        <section className="mt-10 grid gap-4 sm:grid-cols-2">
          <div className="card border-l-4 border-l-brand-gold p-5">
            <p className="text-sm text-brand-muted">
              <span className="font-bold text-brand-navy">Shop with {storeName}.</span> Your order is credited to this store and support is available through the contact options above.
            </p>
          </div>
          <div className="card flex flex-col justify-between border-l-4 border-l-brand-navy p-5">
            <div>
              <p className="font-bold text-brand-navy">Want your own store like this?</p>
              <p className="mt-1 text-sm text-brand-muted">
                Create your own branded store - your name, your link, your WhatsApp - and earn commission on every sale.
              </p>
            </div>
            <Link href={`/register?type=reseller&ref=${store.code}`} className="btn-gold btn-sm mt-4 self-start">
              Create your own store →
            </Link>
          </div>
        </section>
        </div>
      </main>

      <ResellerSiteFooter
        storeName={storeName}
        username={store.username}
        logoUrl={store.storeLogoUrl}
        tagline={store.storeTagline}
        whatsapp={store.storeWhatsApp}
        supportPhone={store.storeSupportPhone}
      />
    </div>
  );
}
