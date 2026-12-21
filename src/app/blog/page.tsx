import { BlogArchive } from "@/components/blog-archive";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { fetchBlogPosts } from "@/lib/marketplace";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Data Bundle Guides and Updates",
  description: "Guides and updates from DataGHmart about buying data bundles, mobile networks and reselling in Ghana.",
  alternates: { canonical: "/blog" },
};
export const dynamic = "force-dynamic";
export default async function BlogPage() {
  const posts = await fetchBlogPosts("main");
  return <div className="min-h-screen"><SiteHeader /><BlogArchive posts={posts} scope="main" /><SiteFooter /></div>;
}
