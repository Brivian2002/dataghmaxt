import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { fetchMarketplaceItems } from "@/lib/marketplace";
import { MarketplaceSection } from "@/components/marketplace-section";
import { ResellerSiteFooter, ResellerStoreNav } from "@/components/storefront";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
  const { username } = await params;
  const store = await db.reseller.findUnique({ where: { username: username.toLowerCase() }, include: { user: { select: { status: true } } } });
  if (!store || store.status !== "active" || store.user.status !== "active") return { title: "Storefront not found", robots: { index: false, follow: false, googleBot: { index: false, follow: false } } };
  const name = store.storeName ?? `@${store.username}`;
  const hasListings = (await fetchMarketplaceItems(store.username)).length > 0;
  return {
    title: `${name} Marketplace`,
    description: `Browse current marketplace listings from ${name} and contact sellers directly.`,
    alternates: { canonical: `/${encodeURIComponent(store.username)}/marketplace` },
    robots: { index: hasListings, follow: true, googleBot: { index: hasListings, follow: true } },
  };
}

export default async function ResellerMarketplacePage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const store = await db.reseller.findUnique({ where: { username: username.toLowerCase() }, include: { user: { select: { status: true } } } });
  if (!store || store.status !== "active" || store.user.status !== "active") notFound();
  const name = store.storeName ?? `@${store.username}`;
  const items = await fetchMarketplaceItems(store.username);
  return <div className="min-h-screen">
    <header className="sticky top-0 z-40 border-b border-brand-line bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4"><Link href={`/${store.username}`} className="font-extrabold text-brand-navy">{name}</Link><Link href={`/${store.username}/products`} className="btn-gold btn-sm">Buy data</Link></div>
      <div className="mx-auto max-w-6xl px-4 pb-3"><ResellerStoreNav username={store.username} active="marketplace" /></div>
    </header>
    <main className="mx-auto min-h-[45vh] max-w-6xl px-4 py-10">
      <div className="mb-5"><p className="section-eyebrow">{name} marketplace</p><h1 className="mt-1 text-3xl font-extrabold text-brand-navy">Products from this store</h1><p className="mt-2 max-w-2xl text-sm text-brand-muted">Browse individual listings and contact each seller directly. Data bundles are on the dedicated Bundles page.</p></div>
      <MarketplaceSection items={items} storeName={name} pageHref={`/${store.username}/marketplace`} />
      {!items.length ? <div className="card mt-6 rounded-3xl p-10 text-center"><p className="font-extrabold text-brand-navy">No marketplace listings yet</p><p className="mt-2 text-sm text-brand-muted">New product listings will appear here when this store publishes them.</p></div> : null}
    </main>
    <ResellerSiteFooter storeName={name} username={store.username} logoUrl={store.storeLogoUrl} tagline={store.storeTagline} whatsapp={store.storeWhatsApp} supportPhone={store.storeSupportPhone} />
  </div>;
}
