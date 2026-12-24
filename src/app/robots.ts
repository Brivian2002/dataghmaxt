import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://dataghmart.vercel.app").replace(/\/$/, "");
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // HTML routes use noindex so crawlers must be able to see the directive.
        // API endpoints are not public search destinations.
        disallow: ["/api"],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
