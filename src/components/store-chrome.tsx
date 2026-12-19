import { getActivePromoPosts } from "@/lib/promo";
import { PromoPopup, type PromoPopupItem } from "@/components/promo-popup";

/** One first-visit promotion popup for all active ads and announcements. */
export async function StoreChrome() {
  const posts = await getActivePromoPosts();
  const items: PromoPopupItem[] = posts.map((post) => ({
    id: post.id,
    kind: post.kind,
    title: post.title,
    message: post.message,
    imageUrl: post.imageUrl,
    ctaLabel: post.ctaLabel,
    ctaUrl: post.ctaUrl,
    accent: post.accent,
  }));

  return <PromoPopup items={items} />;
}
