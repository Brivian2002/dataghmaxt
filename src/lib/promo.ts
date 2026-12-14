import { db } from "@/lib/db";
import type { PromoPost } from "@prisma/client";

/**
 * Active storefront content (ads + announcements) posted from Super Admin.
 * Never throws - a missing table or DB hiccup must not break the storefront.
 */
export async function getActivePromoPosts(): Promise<PromoPost[]> {
  try {
    return await db.promoPost.findMany({
      where: { active: true },
      orderBy: [{ pinned: "desc" }, { sortOrder: "asc" }, { createdAt: "desc" }],
      take: 20,
    });
  } catch (e) {
    console.error("[promo] failed to load storefront posts:", e instanceof Error ? e.message : e);
    return [];
  }
}

export function accentClasses(accent: string): { chip: string; card: string; button: string } {
  switch (accent) {
    case "navy":
      return {
        chip: "bg-brand-navy/10 text-brand-navy",
        card: "border-brand-navy/20 bg-brand-navy text-white",
        button: "btn-gold",
      };
    case "success":
      return {
        chip: "bg-brand-success/15 text-emerald-700",
        card: "border-emerald-300/60 bg-emerald-50",
        button: "btn-navy",
      };
    case "info":
      return {
        chip: "bg-brand-info/15 text-blue-700",
        card: "border-blue-300/60 bg-blue-50",
        button: "btn-navy",
      };
    default:
      return {
        chip: "bg-brand-gold/20 text-brand-goldHover",
        card: "border-brand-gold/40 bg-brand-goldLight/30",
        button: "btn-navy",
      };
  }
}
