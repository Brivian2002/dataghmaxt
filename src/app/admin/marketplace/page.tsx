import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { MarketplaceToggle } from "@/components/marketplace-toggle";
import { StorePublisher } from "@/components/store-publisher";

export const dynamic = "force-dynamic";

export default async function AdminMarketplacePage() {
  const user = await getSessionUser();
  if (!user || (user.role !== "admin" && user.role !== "super_admin")) return null;
  const config = await db.marketplaceConfig.findUnique({ where: { id: "default" } });
  return <div className="space-y-4"><div><h1 className="admin-head">Store Content</h1><p className="admin-sub mt-1">Create one post and choose whether it belongs in Marketplace or Blog. Posts are saved to DataGHmart and can sync to Blogger when configured.</p></div><MarketplaceToggle initialEnabled={config?.enabled === true} /><StorePublisher scope="main" /></div>;
}
