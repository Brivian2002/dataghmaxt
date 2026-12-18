import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { marketplaceEnabled } from "@/lib/marketplace";
import { BloggerPostForm } from "@/components/blogger-post-form";
import { PostManager } from "@/components/post-manager";

export const dynamic = "force-dynamic";

export default async function ResellerMarketplacePage() {
  const user = await getSessionUser();
  if (!user) return null;
  const reseller = await db.reseller.findUnique({ where: { userId: user.id } });
  if (!reseller) return null;
  const enabled = await marketplaceEnabled();
  return <div className="space-y-4"><div><h1 className="admin-head">Marketplace</h1><p className="admin-sub mt-1">Your storefront publishing · <span className={enabled ? "text-emerald-300" : "text-amber-300"}>{enabled ? "ON" : "OFF"}</span></p></div><BloggerPostForm kind="marketplace" scope={reseller.username} /><BloggerPostForm kind="blog" scope={reseller.username} /><PostManager kind="marketplace" /><PostManager kind="blog" /></div>;
}
