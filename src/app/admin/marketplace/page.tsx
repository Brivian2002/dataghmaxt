import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { MarketplaceToggle } from "@/components/marketplace-toggle";
import { MarketplacePublisher } from "@/components/marketplace-publisher";

export const dynamic = "force-dynamic";

export default async function AdminMarketplacePage() {
  const user = await getSessionUser();
  if (!user || (user.role !== "admin" && user.role !== "super_admin")) return null;
  const config = await db.marketplaceConfig.findUnique({ where: { id: "default" } });
  const hasBlog = Boolean(process.env.BLOGGER_BLOG_ID);
  const hasReadKey = Boolean(process.env.BLOGGER_API_KEY);
  const hasPublishToken = Boolean(process.env.BLOGGER_ACCESS_TOKEN);
  return <div className="space-y-6"><div><h1 className="admin-head">Marketplace</h1><p className="admin-sub mt-1">Control community listings powered by Blogger.</p></div><MarketplaceToggle initialEnabled={config?.enabled === true} bloggerConfigured={hasBlog && hasReadKey} /><MarketplacePublisher /><div className="admin-card max-w-3xl p-6"><p className="font-extrabold text-white">Blogger connection</p><div className="mt-3 space-y-2 text-sm text-slate-300"><p><code>BLOGGER_BLOG_ID</code> — {hasBlog ? <span className="text-emerald-300">configured</span> : <span className="text-amber-300">missing</span>}.</p><p><code>BLOGGER_API_KEY</code> — {hasReadKey ? <span className="text-emerald-300">configured for reading</span> : <span className="text-amber-300">missing</span>}.</p><p><code>BLOGGER_ACCESS_TOKEN</code> — {hasPublishToken ? <span className="text-emerald-300">configured for publishing</span> : <span className="text-amber-300">missing</span>}.</p><p className="pt-2 text-xs leading-relaxed text-slate-400">Blogger post creation requires OAuth 2.0 with the Blogger scope; an API key can read a public blog but cannot publish posts. Keep all three values in Vercel/server environment variables only, never in NEXT_PUBLIC_* variables or browser code.</p></div></div></div>;
}
