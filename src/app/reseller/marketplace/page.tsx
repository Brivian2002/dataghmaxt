import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { marketplaceEnabled } from "@/lib/marketplace";

export const dynamic = "force-dynamic";

export default async function ResellerMarketplacePage() {
  const user = await getSessionUser();
  if (!user) return null;
  const reseller = await db.reseller.findUnique({ where: { userId: user.id } });
  if (!reseller) return null;
  const enabled = await marketplaceEnabled();
  return <div className="space-y-6"><div><h1 className="admin-head">Marketplace</h1><p className="admin-sub mt-1">Community listings are managed by the platform and appear on your storefront when enabled.</p></div><div className="admin-card max-w-2xl p-6"><div className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-lg font-extrabold text-white">Store marketplace</p><p className="mt-1 text-sm text-slate-400">Status: <span className={enabled ? "font-bold text-emerald-300" : "font-bold text-amber-300"}>{enabled ? "Live" : "Currently hidden"}</span></p></div><Link href={`/${reseller.username}#marketplace`} className="btn-gold">Open storefront</Link></div><p className="mt-5 text-sm leading-relaxed text-slate-300">Your reseller name and bundle store remain the main identity. Marketplace sellers contact customers through WhatsApp; phone digits are not printed.</p></div></div>;
}
