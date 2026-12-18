import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { fetchMarketplaceItems } from "@/lib/marketplace";
import { MarketplaceSection } from "@/components/marketplace-section";

export const dynamic = "force-dynamic";
export default async function MarketplacePage() {
  const items = await fetchMarketplaceItems("main");
  return <div className="min-h-screen"><SiteHeader /><main className="mx-auto max-w-6xl px-4 py-10"><div className="mb-6 flex items-end justify-between gap-4"><div><p className="section-eyebrow">DataGHmart marketplace</p><h1 className="mt-1 text-3xl font-extrabold text-brand-navy">Main store listings</h1></div><Link href="/blog" className="btn-outline btn-sm">Read blog</Link></div><MarketplaceSection items={items} /><p className="py-12 text-center text-sm text-brand-muted">{items.length ? "" : "New listings will appear here when the marketplace is live."}</p></main><SiteFooter /></div>;
}
