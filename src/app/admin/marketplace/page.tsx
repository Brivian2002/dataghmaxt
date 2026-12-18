import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { MarketplaceToggle } from "@/components/marketplace-toggle";
import { bloggerConfigured } from "@/lib/marketplace";
import { BloggerPostForm } from "@/components/blogger-post-form";

export const dynamic = "force-dynamic";

export default async function AdminMarketplacePage() {
  const user = await getSessionUser();
  if (!user || (user.role !== "admin" && user.role !== "super_admin")) return null;
  const config = await db.marketplaceConfig.findUnique({ where: { id: "default" } });
  return <div className="space-y-4"><div><h1 className="admin-head">Marketplace</h1><p className="admin-sub mt-1">Main storefront publishing</p></div><MarketplaceToggle initialEnabled={config?.enabled === true} bloggerConfigured={bloggerConfigured()} /><BloggerPostForm kind="marketplace" scope="main" /><BloggerPostForm kind="blog" scope="main" /><div className="admin-card max-w-3xl p-4 text-xs text-slate-400"><p className="font-bold text-white">Blogger OAuth</p><p className="mt-1">Uses BLOGGER_BLOG_ID and server-side OAuth access/refresh credentials. Keep credentials in Vercel environment variables.</p></div></div>;
}
