import type { MetadataRoute } from "next";
import { db } from "@/lib/db";
import { fetchBlogPosts, fetchMarketplaceItems } from "@/lib/marketplace";
import { NETWORK_LANDING_PAGES } from "@/lib/network-landing-pages";

/**
 * Site map for crawlers: every public page plus the active reseller
 * storefronts. A database problem never breaks the sitemap - the static
 * routes are still emitted.
 */
function baseUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "https://dataghmart.vercel.app").replace(/\/$/, "");
}

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = baseUrl();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${base}/` },
    { url: `${base}/buy` },
    ...NETWORK_LANDING_PAGES.map((network) => ({ url: `${base}/buy/${network.slug}` })),
    { url: `${base}/resellers` },
    { url: `${base}/about` },
    { url: `${base}/contact` },
  ];

  let storeRoutes: MetadataRoute.Sitemap = [];
  try {
    const resellers = await db.reseller.findMany({
      where: { status: "active", user: { status: "active" } },
      select: { username: true },
    });
    storeRoutes = resellers.map((r) => ({
      url: `${base}/${encodeURIComponent(r.username)}`,
    }));
  } catch (e) {
    console.error("[sitemap] reseller store lookup failed:", e instanceof Error ? e.message : e);
  }

  let blogRoutes: MetadataRoute.Sitemap = [];
  try {
    const posts = await fetchBlogPosts("main");
    const articles = posts
      .filter((post) => post.title.trim() && post.excerpt.trim())
      .map((post) => ({ url: `${base}${post.url}` }));
    if (articles.length) blogRoutes = [{ url: `${base}/blog` }, ...articles];
  } catch (e) {
    console.error("[sitemap] blog lookup failed:", e instanceof Error ? e.message : e);
  }

  let marketplaceRoutes: MetadataRoute.Sitemap = [];
  try {
    if ((await fetchMarketplaceItems("main")).length) marketplaceRoutes = [{ url: `${base}/marketplace` }];
  } catch (e) {
    console.error("[sitemap] marketplace lookup failed:", e instanceof Error ? e.message : e);
  }

  return [...staticRoutes, ...storeRoutes, ...blogRoutes, ...marketplaceRoutes];
}
