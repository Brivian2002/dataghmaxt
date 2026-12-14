import { db } from "@/lib/db";
import { AdsManager, type PromoPostLite } from "@/components/admin-ads";

export const metadata = { title: "Ads & Announcements" };
export const dynamic = "force-dynamic";

export default async function AdminAdsPage() {
  const posts = await db.promoPost.findMany({ orderBy: [{ pinned: "desc" }, { sortOrder: "asc" }, { createdAt: "desc" }] });
  const lite: PromoPostLite[] = posts.map((p) => ({
    id: p.id,
    kind: p.kind,
    title: p.title,
    message: p.message,
    imageUrl: p.imageUrl,
    ctaLabel: p.ctaLabel,
    ctaUrl: p.ctaUrl,
    accent: p.accent,
    active: p.active,
    pinned: p.pinned,
    sortOrder: p.sortOrder,
    updatedAt: p.updatedAt.toISOString(),
  }));

  return (
    <div className="space-y-6">
      <div className="admin-card p-5 sm:p-6">
        <p className="text-lg font-extrabold text-white">Ads &amp; Announcements</p>
        <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-400">
          Post product promotions and store announcements. Ads appear as highlight cards on the homepage; announcements scroll in the golden ticker bar on every storefront page. Pinned ads pop up once per visitor session.
        </p>
      </div>
      <AdsManager posts={lite} />
    </div>
  );
}
