import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { fetchBlogPosts } from "@/lib/marketplace";

export const dynamic = "force-dynamic";
export default async function BlogPage() {
  const posts = await fetchBlogPosts("main");
  return <div className="min-h-screen"><SiteHeader /><main className="mx-auto max-w-5xl px-4 py-10"><div className="mb-8"><p className="section-eyebrow">Community journal</p><h1 className="mt-1 text-3xl font-extrabold text-brand-navy">DataGHmart blog</h1><p className="mt-2 max-w-2xl text-sm text-brand-muted">Helpful connectivity stories and updates. Public replies are shown without Blogger usernames.</p></div><div className="grid gap-4 md:grid-cols-2">{posts.map((post) => <article key={post.id} className="card p-5"><h2 className="text-xl font-extrabold text-brand-navy">{post.title}</h2><p className="mt-3 text-sm leading-relaxed text-brand-muted">{post.excerpt}</p><div className="mt-5 flex items-center gap-3"><a href={post.url} target="_blank" rel="noreferrer" className="btn-gold btn-sm">Read & reply</a><span className="text-xs text-brand-muted">Community discussion</span></div></article>)}</div>{!posts.length ? <p className="py-12 text-center text-sm text-brand-muted">No blog posts published yet.</p> : null}<div className="dark-panel mt-10 p-5"><p className="font-extrabold text-white">Community replies</p><p className="mt-1 text-sm text-slate-300">Replies are handled through Blogger and presented here without author names.</p></div></main><SiteFooter /></div>;
}
