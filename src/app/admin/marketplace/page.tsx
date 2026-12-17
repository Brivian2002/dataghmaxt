import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { MarketplaceToggle } from "@/components/marketplace-toggle";

export const dynamic = "force-dynamic";

export default async function AdminMarketplacePage() {
  const user = await getSessionUser();
  if (!user || (user.role !== "admin" && user.role !== "super_admin")) return null;
  const config = await db.marketplaceConfig.findUnique({ where: { id: "default" } });
  return <div className="space-y-6"><div><h1 className="admin-head">Marketplace</h1><p className="admin-sub mt-1">Control community listings powered by Blogger.</p></div><MarketplaceToggle initialEnabled={config?.enabled === true} bloggerConfigured={Boolean(process.env.BLOGGER_BLOG_ID && process.env.BLOGGER_API_KEY)} /><div className="admin-card max-w-2xl p-6"><p className="font-extrabold text-white">Required server settings</p><div className="mt-3 space-y-2 text-sm text-slate-300"><p><code>BLOGGER_BLOG_ID</code> — your Blogger blog ID.</p><p><code>BLOGGER_API_KEY</code> — a Google API key with Blogger API access.</p><p className="pt-2 text-xs leading-relaxed text-slate-400">Keep both values in Vercel/server environment variables only. Never add them to NEXT_PUBLIC_* variables or browser code.</p></div></div></div>;
}
