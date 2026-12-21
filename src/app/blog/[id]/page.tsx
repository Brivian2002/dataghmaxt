import { notFound } from "next/navigation";
import { BlogArticle } from "@/components/blog-article";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { fetchBlogPosts } from "@/lib/marketplace";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const post = (await fetchBlogPosts("main")).find((item) => item.id === id);
  if (!post) return { title: "Article not found", robots: { index: false, follow: false } };
  const url = `/blog/${encodeURIComponent(post.id)}`;
  const image = post.imageUrl || "/logo.png";
  return {
    title: post.title,
    description: post.excerpt || `Read ${post.title} on the DataGHmart blog for Ghana data bundle buyers and resellers.`,
    alternates: { canonical: url },
    openGraph: { type: "article", title: post.title, description: post.excerpt, url, siteName: "DataGHmart", images: [{ url: image, alt: post.title }] },
    twitter: { card: "summary_large_image", title: post.title, description: post.excerpt, images: [image] },
  };
}

export default async function BlogArticlePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const post = (await fetchBlogPosts("main")).find((item) => item.id === id);
  if (!post) notFound();
  return <div className="min-h-screen"><SiteHeader /><BlogArticle post={post} scope="main" storeName="DataGHmart" archiveHref="/blog" /><SiteFooter /></div>;
}
