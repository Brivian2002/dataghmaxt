import { BlogArchive } from "@/components/blog-archive";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { fetchBlogPosts } from "@/lib/marketplace";

export const dynamic = "force-dynamic";
export default async function BlogPage() {
  const posts = await fetchBlogPosts("main");
  return <div className="min-h-screen"><SiteHeader /><BlogArchive posts={posts} scope="main" /><SiteFooter /></div>;
}
