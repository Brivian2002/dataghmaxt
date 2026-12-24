import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { fetchBlogPosts } from "@/lib/marketplace";
import { BlogArchive } from "@/components/blog-archive";
import { ResellerSiteFooter, ResellerStoreNav } from "@/components/storefront";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
  const { username } = await params;
  const store = await db.reseller.findUnique({ where: { username: username.toLowerCase() }, include: { user: { select: { status: true } } } });
  if (!store || store.status !== "active" || store.user.status !== "active") return { title: "Storefront not found", robots: { index: false, follow: false, googleBot: { index: false, follow: false } } };
  const name = store.storeName ?? `@${store.username}`;
  const hasArticles = (await fetchBlogPosts(store.username)).some((post) => post.title.trim() && post.excerpt.trim());
  return {
    title: `${name} Journal`,
    description: `Read news and articles from ${name}, a DataGHmart reseller store.`,
    alternates: { canonical: `/${encodeURIComponent(store.username)}/blog` },
    robots: { index: hasArticles, follow: true, googleBot: { index: hasArticles, follow: true } },
  };
}

export default async function ResellerBlogPage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const store = await db.reseller.findUnique({ where: { username: username.toLowerCase() }, include: { user: { select: { status: true } } } });
  if (!store || store.status !== "active" || store.user.status !== "active") notFound();
  const name = store.storeName ?? `@${store.username}`;
  const posts = await fetchBlogPosts(store.username);
  return <div className="min-h-screen">
    <header className="sticky top-0 z-40 border-b border-brand-line bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4"><Link href={`/${store.username}`} className="font-extrabold text-brand-navy">{name}</Link><Link href={`/${store.username}/products`} className="btn-gold btn-sm">Buy data</Link></div>
      <div className="mx-auto max-w-6xl px-4 pb-3"><ResellerStoreNav username={store.username} active="blog" /></div>
    </header>
    <BlogArchive posts={posts} scope={store.username} storeName={name} />
    <ResellerSiteFooter storeName={name} username={store.username} logoUrl={store.storeLogoUrl} tagline={store.storeTagline} whatsapp={store.storeWhatsApp} supportPhone={store.storeSupportPhone} />
  </div>;
}
