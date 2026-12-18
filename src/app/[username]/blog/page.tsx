import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { fetchBlogPosts } from "@/lib/marketplace";
import { ResellerSiteFooter } from "@/components/storefront";

export const dynamic = "force-dynamic";
export default async function ResellerBlogPage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const store = await db.reseller.findUnique({ where: { username: username.toLowerCase() }, include: { user: { select: { status: true } } } });
  if (!store || store.status !== "active" || store.user.status !== "active") notFound();
  const name = store.storeName ?? `@${store.username}`; const posts = await fetchBlogPosts(store.username);
  return <div className="min-h-screen"><header className="border-b border-brand-line bg-white"><div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4"><Link href={`/${store.username}`} className="font-extrabold text-brand-navy">{name}</Link><Link href={`/${store.username}/marketplace`} className="btn-outline btn-sm">Marketplace</Link></div></header><main className="mx-auto max-w-5xl px-4 py-10"><p className="section-eyebrow">{name} journal</p><h1 className="mt-1 text-3xl font-extrabold text-brand-navy">News and community</h1><div className="mt-8 grid gap-4 md:grid-cols-2">{posts.map((post) => <article key={post.id} className="card p-5"><h2 className="text-xl font-extrabold text-brand-navy">{post.title}</h2><p className="mt-3 text-sm leading-relaxed text-brand-muted">{post.excerpt}</p><a href={post.url} target="_blank" rel="noreferrer" className="btn-gold btn-sm mt-5">Read & reply</a></article>)}</div>{!posts.length ? <p className="py-12 text-center text-sm text-brand-muted">No blog posts published yet.</p> : null}</main><ResellerSiteFooter storeName={name} username={store.username} logoUrl={store.storeLogoUrl} tagline={store.storeTagline} whatsapp={store.storeWhatsApp} supportPhone={store.storeSupportPhone} /></div>;
}
