import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { marketplaceEnabled } from "@/lib/marketplace";
import { StorePublisher } from "@/components/store-publisher";

export const dynamic = "force-dynamic";

export default async function ResellerMarketplacePage() {
  const user = await getSessionUser();
  if (!user) return null;
  const reseller = await db.reseller.findUnique({ where: { userId: user.id } });
  if (!reseller) return null;
  const enabled = await marketplaceEnabled();
  return <div className="space-y-4"><div><p className="section-eyebrow">Storefront</p><h1 className="admin-head mt-1">Store Content</h1><p className="admin-sub mt-1">Create products for your Marketplace or articles for your Blog. Posts are saved under your store, /{reseller.username}. Blogger sync: <span className={enabled ? "text-emerald-300" : "text-amber-300"}>{enabled ? "available for imports" : "optional/off"}</span>.</p></div><StorePublisher scope={reseller.username} /></div>;
}
