import type { MetadataRoute } from "next";
import { db } from "@/lib/db";
import { fetchBlogPosts } from "@/lib/marketplace";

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
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${base}/`, lastModified: now, changeFrequency: "hourly", priority: 1 },
    { url: `${base}/buy`, lastModified: now, changeFrequency: "hourly", priority: 0.9 },
    { url: `${base}/track`, lastModified: now, changeFrequency: "weekly", priority: 0.7 },
    { url: `${base}/resellers`, lastModified: now, changeFrequency: "weekly", priority: 0.8 },
    { url: `${base}/about`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    { url: `${base}/contact`, lastModified: now, changeFrequency: "monthly", priority: 0.6 },
    { url: `${base}/blog`, lastModified: now, changeFrequency: "weekly", priority: 0.6 },
  ];

  let storeRoutes: MetadataRoute.Sitemap = [];
  try {
    const resellers = await db.reseller.findMany({
      where: { status: "active", user: { status: "active" } },
      select: { username: true, createdAt: true },
      take: 500,
    });
    storeRoutes = resellers.map((r) => ({
      url: `${base}/${r.username}`,
      lastModified: r.createdAt ?? now,
      changeFrequency: "daily",
      priority: 0.7,
    }));
  } catch (e) {
    console.error("[sitemap] reseller store lookup failed:", e instanceof Error ? e.message : e);
  }

  let blogRoutes: MetadataRoute.Sitemap = [];
  try {
    const posts = await fetchBlogPosts("main");
    blogRoutes = posts
      .filter((post) => post.title.trim() && post.excerpt.trim())
      .map((post) => {
        const published = post.published ? new Date(post.published) : null;
        return {
          url: `${base}${post.url}`,
          ...(published && !Number.isNaN(published.getTime()) ? { lastModified: published } : {}),
          changeFrequency: "monthly" as const,
          priority: 0.5,
        };
      });
  } catch (e) {
    console.error("[sitemap] blog lookup failed:", e instanceof Error ? e.message : e);
  }

  return [...staticRoutes, ...storeRoutes, ...blogRoutes];
}
