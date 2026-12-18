import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { fetchBlogPosts, postHtml } from "@/lib/marketplace";
import { ResellerSiteFooter } from "@/components/storefront";

export const dynamic = "force-dynamic";
export default async function ResellerBlogPage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const store = await db.reseller.findUnique({ where: { username: username.toLowerCase() }, include: { user: { select: { status: true } } } });
  if (!store || store.status !== "active" || store.user.status !== "active") notFound();
  const name = store.storeName ?? `@${store.username}`; const posts = await fetchBlogPosts(store.username);
  return <div className="min-h-screen"><header className="border-b border-brand-line bg-white"><div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4"><Link href={`/${store.username}`} className="font-extrabold text-brand-navy">{name}</Link><Link href={`/${store.username}/marketplace`} className="btn-outline btn-sm">Marketplace</Link></div></header><main className="mx-auto max-w-5xl px-4 py-10"><p className="section-eyebrow">{name} journal</p><h1 className="mt-1 text-3xl font-extrabold text-brand-navy">News and community</h1><div className="mt-8 space-y-6">{posts.map((post) => <article key={post.id} className="overflow-hidden rounded-3xl border border-brand-line bg-white shadow-card">{post.imageUrl ? <img src={post.imageUrl} alt="" className="h-52 w-full object-cover" /> : null}<div className="p-6"><p className="text-xs font-bold uppercase tracking-[0.16em] text-brand-goldHover">Community article</p><h2 className="mt-2 text-2xl font-extrabold text-brand-navy">{post.title}</h2><div className="mt-5 max-h-72 overflow-x-auto text-sm leading-7 text-brand-muted" dangerouslySetInnerHTML={{ __html: postHtml(post.content) }} /><div className="mt-6 border-t border-brand-line pt-4"><p className="text-sm font-extrabold text-brand-navy">Join the discussion</p><textarea className="input mt-3 min-h-20 w-full" placeholder="Share a helpful reply…" aria-label={`Reply to ${post.title}`} /><button className="btn-outline btn-sm mt-3" type="button">Send reply</button></div></div></article>)}</div>{!posts.length ? <div className="card mt-8 p-10 text-center"><p className="font-extrabold text-brand-navy">This journal is ready for its first story.</p></div> : null}</main><ResellerSiteFooter storeName={name} username={store.username} logoUrl={store.storeLogoUrl} tagline={store.storeTagline} whatsapp={store.storeWhatsApp} supportPhone={store.storeSupportPhone} /></div>;
}
