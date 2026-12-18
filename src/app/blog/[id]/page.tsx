import { notFound } from "next/navigation";
import { BlogArticle } from "@/components/blog-article";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { fetchBlogPosts } from "@/lib/marketplace";

export const dynamic = "force-dynamic";

export default async function BlogArticlePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const post = (await fetchBlogPosts("main")).find((item) => item.id === id);
  if (!post) notFound();
  return <div className="min-h-screen"><SiteHeader /><BlogArticle post={post} scope="main" storeName="DataGHmart" archiveHref="/blog" /><SiteFooter /></div>;
}
