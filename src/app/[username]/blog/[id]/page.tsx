import Link from "next/link";
import { notFound } from "next/navigation";
import { BlogArticle } from "@/components/blog-article";
import { ResellerSiteFooter, ResellerStoreNav } from "@/components/storefront";
import { db } from "@/lib/db";
import { fetchBlogPosts } from "@/lib/marketplace";

export const dynamic = "force-dynamic";

export default async function ResellerBlogArticlePage({ params }: { params: Promise<{ username: string; id: string }> }) {
  const { username, id } = await params;
  const store = await db.reseller.findUnique({ where: { username: username.toLowerCase() }, include: { user: { select: { status: true } } } });
  if (!store || store.status !== "active" || store.user.status !== "active") notFound();
  const post = (await fetchBlogPosts(store.username)).find((item) => item.id === id);
  if (!post) notFound();
  const name = store.storeName ?? `@${store.username}`;
  return <div className="min-h-screen">
    <header className="sticky top-0 z-40 border-b border-brand-line bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4"><Link href={`/${store.username}`} className="font-extrabold text-brand-navy">{name}</Link><Link href={`/${store.username}/products`} className="btn-gold btn-sm">Buy data</Link></div>
      <div className="mx-auto max-w-6xl px-4 pb-3"><ResellerStoreNav username={store.username} active="blog" /></div>
    </header>
    <BlogArticle post={post} scope={store.username} storeName={name} archiveHref={`/${store.username}/blog`} />
    <ResellerSiteFooter storeName={name} username={store.username} logoUrl={store.storeLogoUrl} tagline={store.storeTagline} whatsapp={store.storeWhatsApp} supportPhone={store.storeSupportPhone} />
  </div>;
}
