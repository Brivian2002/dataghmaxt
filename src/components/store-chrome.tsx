import { getActivePromoPosts } from "@/lib/promo";
import { NoticeTicker, type TickerItem } from "@/components/notice-ticker";
import { PromoPopup, type PinnedAd } from "@/components/promo-popup";

/** Storefront content bar + pinned ad popup, fed from Super Admin > Ads & Announcements. */
export async function StoreChrome() {
  const posts = await getActivePromoPosts();
  const announcements: TickerItem[] = posts
    .filter((p) => p.kind === "announcement")
    .slice(0, 8)
    .map((p) => ({ id: p.id, title: p.title, message: p.message, ctaLabel: p.ctaLabel, ctaUrl: p.ctaUrl }));
  const pinned = posts.find((p) => p.kind === "ad" && p.pinned) ?? null;
  const pinnedAd: PinnedAd | null = pinned
    ? { id: pinned.id, title: pinned.title, message: pinned.message, imageUrl: pinned.imageUrl, ctaLabel: pinned.ctaLabel, ctaUrl: pinned.ctaUrl }
    : null;
  return (
    <>
      <NoticeTicker items={announcements} />
      <PromoPopup ad={pinnedAd} />
    </>
  );
}
