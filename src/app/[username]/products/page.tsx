import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { db } from "@/lib/db";
import { fetchMashupPackages, getStorefrontCatalogue } from "@/lib/current-store";
import { loadResellerPrices, loadResellerBasePrices, applyResellerPrice, applyResellerMashupPrice } from "@/lib/storefront-pricing";
import { ResellerSiteFooter, ResellerStoreNav } from "@/components/storefront";
import { ThemeToggle } from "@/components/theme-toggle";
import { DeliveryTrackerPanel } from "@/components/delivery-tracker-panel";
import { ResellerNetworkCatalogue } from "@/components/reseller-network-catalogue";

export const dynamic = "force-dynamic";

async function getStorefront(username: string) {
  const reseller = await db.reseller.findUnique({
    where: { username: username.toLowerCase() },
    include: { user: { select: { status: true } } },
  });
  if (!reseller || reseller.status !== "active" || reseller.user.status !== "active") return null;
  return reseller;
}

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
  const { username } = await params;
  const store = await getStorefront(username);
  if (!store) return { title: "Storefront not found" };
  const name = store.storeName ?? `@${store.username}`;
  return {
    title: `Bundles | ${name}`,
    description: `Browse live data bundles and network offers at ${name}'s current storefront prices.`,
    alternates: { canonical: `/${encodeURIComponent(store.username)}` },
  };
}

export default async function ResellerProductsPage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const store = await getStorefront(username);
  if (!store) notFound();

  const [products, mashupPackages, resellerPrices, basePrices] = await Promise.all([
    getStorefrontCatalogue({ resellerId: store.id }),
    fetchMashupPackages({ resellerId: store.id }),
    loadResellerPrices(store.id),
    loadResellerBasePrices(),
  ]);
  // Keep the platform base-price floor authoritative, then apply only this store's overrides.
  const baseProducts = products.map((product) => ({
    ...product,
    priceMinor: basePrices.get(product.sku) ?? product.priceMinor,
    originalPriceMinor: null,
    isOnSale: false,
  }));
  const pricedProducts = baseProducts.map((product) => applyResellerPrice(product, resellerPrices));
  const pricedMashupPackages = mashupPackages.map((packageItem) => applyResellerMashupPrice(packageItem, resellerPrices));
  const storeName = store.storeName ?? `@${store.username}`;
  const whatsappDigits = (store.storeWhatsApp ?? "").replace(/[^0-9]/g, "");

  return <div className="flex min-h-screen flex-col">
    <header className="sticky top-0 z-40 border-b border-brand-line/70 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
        <Link href={`/${store.username}`} aria-label={`${storeName} home`} className="flex min-w-0 items-center gap-2.5">
          {store.storeLogoUrl ? <img src={store.storeLogoUrl} alt={`${storeName} logo`} className="h-9 w-9 shrink-0 rounded-xl object-cover" /> : null}
          <span className="truncate text-base font-extrabold tracking-tight text-brand-navy">{storeName}</span>
        </Link>
        <div className="flex shrink-0 items-center gap-2">
          <ThemeToggle />
          <Link href="/track" className="hidden text-sm font-semibold text-brand-navy hover:text-brand-goldHover sm:inline-flex">Track order</Link>
          {whatsappDigits ? <a href={`https://wa.me/${whatsappDigits}`} target="_blank" rel="noopener noreferrer" className="hidden rounded-xl border border-brand-line px-3 py-1.5 text-sm font-semibold text-brand-navy hover:border-brand-gold sm:inline-flex">WhatsApp</a> : null}
          <Link href={`/${store.username}`} className="btn-outline btn-sm">Store home</Link>
        </div>
      </div>
      <div className="mx-auto max-w-6xl px-4 pb-3"><ResellerStoreNav username={store.username} active="products" /></div>
    </header>

    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:py-10">
      <section className="mb-8"><DeliveryTrackerPanel compact /></section>
      <header className="mb-4">
        <p className="section-eyebrow">{storeName} · Bundles</p>
        <h1 className="mt-1 text-3xl font-extrabold text-brand-navy">Network bundles</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-brand-muted">Choose a network to browse offers. Prices reflect this storefront, with the platform base-price floor enforced at checkout.</p>
      </header>
      <ResellerNetworkCatalogue products={pricedProducts} mashupPackages={pricedMashupPackages} username={store.username} storeName={storeName} resellerCode={store.code} initialNetwork="MTN" />
    </main>

    <ResellerSiteFooter storeName={storeName} username={store.username} logoUrl={store.storeLogoUrl} tagline={store.storeTagline} whatsapp={store.storeWhatsApp} supportPhone={store.storeSupportPhone} />
  </div>;
}
