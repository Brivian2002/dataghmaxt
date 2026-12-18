import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { MarketplaceToggle } from "@/components/marketplace-toggle";
import { BloggerPostForm } from "@/components/blogger-post-form";
import { PostManager } from "@/components/post-manager";

export const dynamic = "force-dynamic";

export default async function AdminMarketplacePage() {
  const user = await getSessionUser();
  if (!user || (user.role !== "admin" && user.role !== "super_admin")) return null;
  const config = await db.marketplaceConfig.findUnique({ where: { id: "default" } });
  return <div className="space-y-4"><div><h1 className="admin-head">Marketplace</h1><p className="admin-sub mt-1">Create products and articles from DataGHmart. Publishing synchronizes through the server-side Blogger integration.</p></div><MarketplaceToggle initialEnabled={config?.enabled === true} /><BloggerPostForm kind="marketplace" scope="main" /><BloggerPostForm kind="blog" scope="main" /><PostManager kind="marketplace" /><PostManager kind="blog" /></div>;
}
