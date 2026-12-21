import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://dataghmart.vercel.app").replace(/\/$/, "");
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin", "/reseller$", "/reseller/", "/api", "/orders"],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
