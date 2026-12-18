import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { fetchMarketplaceItems } from "@/lib/marketplace";
import { MarketplaceSection } from "@/components/marketplace-section";
import { ResellerSiteFooter } from "@/components/storefront";

export const dynamic = "force-dynamic";
export default async function ResellerMarketplacePage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const store = await db.reseller.findUnique({ where: { username: username.toLowerCase() }, include: { user: { select: { status: true } } } });
  if (!store || store.status !== "active" || store.user.status !== "active") notFound();
  const name = store.storeName ?? `@${store.username}`; const items = await fetchMarketplaceItems(store.username);
  return <div className="min-h-screen"><header className="border-b border-brand-line bg-white"><div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4"><Link href={`/${store.username}`} className="font-extrabold text-brand-navy">{name}</Link><nav className="flex items-center gap-2"><Link href={`/${store.username}/blog`} className="btn-outline btn-sm">Blog</Link><Link href={`/${store.username}`} className="btn-gold btn-sm">Buy data</Link></nav></div></header><main className="mx-auto max-w-6xl px-4 py-10"><div className="mb-6"><p className="section-eyebrow">{name} marketplace</p><h1 className="mt-1 text-3xl font-extrabold text-brand-navy">Products from this store</h1></div><MarketplaceSection items={items} storeName={name} pageHref={`/${store.username}/marketplace`} /><p className="py-12 text-center text-sm text-brand-muted">{items.length ? "" : "New listings will appear here when this store publishes them."}</p></main><ResellerSiteFooter storeName={name} username={store.username} logoUrl={store.storeLogoUrl} tagline={store.storeTagline} whatsapp={store.storeWhatsApp} supportPhone={store.storeSupportPhone} /></div>;
}
