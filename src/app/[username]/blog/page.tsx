import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { fetchBlogPosts, postHtml } from "@/lib/marketplace";
import { CommunityReplies } from "@/components/community-replies";
import { ResellerSiteFooter, ResellerStoreNav } from "@/components/storefront";

export const dynamic = "force-dynamic";
export default async function ResellerBlogPage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const store = await db.reseller.findUnique({ where: { username: username.toLowerCase() }, include: { user: { select: { status: true } } } });
  if (!store || store.status !== "active" || store.user.status !== "active") notFound();
  const name = store.storeName ?? `@${store.username}`;
  const posts = await fetchBlogPosts(store.username);
  return <div className="min-h-screen">
    <header className="sticky top-0 z-40 border-b border-brand-line bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4"><Link href={`/${store.username}`} className="font-extrabold text-brand-navy">{name}</Link><Link href={`/${store.username}#buy`} className="btn-gold btn-sm">Buy data</Link></div>
      <div className="mx-auto max-w-6xl px-4 pb-3"><ResellerStoreNav username={store.username} active="blog" /></div>
    </header>
    <main className="mx-auto min-h-[45vh] max-w-6xl px-4 py-10">
      <p className="section-eyebrow">{name} journal</p><h1 className="mt-1 text-3xl font-extrabold text-brand-navy">News and community</h1><p className="mt-2 max-w-2xl text-sm text-brand-muted">Updates and stories from this store. Browse bundle offers and marketplace listings in their own sections.</p>
      <div className="mt-8 grid gap-5 lg:grid-cols-2">{posts.map((post) => <article key={post.id} className="overflow-hidden rounded-3xl border border-brand-line bg-white shadow-card">{post.imageUrl ? <img src={post.imageUrl} alt="" className="h-52 w-full object-cover" /> : null}<div className="p-6"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-bold uppercase tracking-[0.16em] text-brand-goldHover">Store journal</p>{post.published ? <time className="text-xs text-brand-muted">{new Date(post.published).toLocaleDateString("en-GB")}</time> : null}</div><h2 className="mt-2 text-xl font-extrabold text-brand-navy">{post.title}</h2><div className="mt-4 text-sm leading-7 text-brand-muted" dangerouslySetInnerHTML={{ __html: postHtml(post.content) }} /><CommunityReplies postId={post.id} storeScope={store.username} /></div></article>)}</div>
      {!posts.length ? <div className="card mt-8 rounded-3xl p-10 text-center"><p className="font-extrabold text-brand-navy">This journal is ready for its first story.</p><p className="mt-2 text-sm text-brand-muted">Check back for updates from {name}.</p></div> : null}
    </main>
    <ResellerSiteFooter storeName={name} username={store.username} logoUrl={store.storeLogoUrl} tagline={store.storeTagline} whatsapp={store.storeWhatsApp} supportPhone={store.storeSupportPhone} />
  </div>;
}
