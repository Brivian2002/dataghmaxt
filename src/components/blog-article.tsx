import Link from "next/link";
import type { BlogItem } from "@/lib/marketplace";
import { postHtml } from "@/lib/marketplace";
import { CommunityReplies } from "@/components/community-replies";
import { BlogFollowForm } from "@/components/blog-follow-form";

function authorInitials(name?: string) {
  const parts = (name || "DataGHmart").trim().split(/\s+/).filter(Boolean);
  return parts.length > 1 ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase() : (parts[0] || "D").slice(0, 2).toUpperCase();
}
export function BlogArticle({ post, scope, storeName = "DataGHmart", archiveHref }: { post: BlogItem; scope: string; storeName?: string; archiveHref: string }) {
  const date = post.published ? new Date(post.published) : null;
  return <article className="mx-auto max-w-3xl px-4 pb-14 pt-10 sm:pt-14">
    <Link href={archiveHref} className="inline-flex items-center gap-2 text-sm font-bold text-brand-muted hover:text-brand-navy">← Back to journal</Link>
    <header className="mt-8"><p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-brand-goldHover">{storeName} journal</p><h1 className="mt-3 font-serif text-3xl font-semibold leading-tight text-brand-navy sm:text-5xl">{post.title}</h1><p className="mt-4 text-sm text-brand-muted">{date && !Number.isNaN(date.valueOf()) ? date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "Recently published"} <span className="px-1.5 text-brand-goldHover">·</span> {post.author || storeName} <span className="ml-2 inline-flex h-7 w-7 items-center justify-center rounded-full bg-brand-gold/15 text-[10px] font-black text-brand-goldHover">{authorInitials(post.author || storeName)}</span></p></header>
    {post.imageUrl ? <img src={post.imageUrl} alt={post.title} className="mx-auto mt-8 max-h-[360px] w-full max-w-2xl rounded-2xl object-contain shadow-card" loading="lazy" /> : null}
    <div className="prose prose-slate mx-auto mt-7 max-w-[68ch] whitespace-pre-wrap text-base leading-8 text-brand-muted" dangerouslySetInnerHTML={{ __html: postHtml(post.content) }} />
    <div className="mt-10"><BlogFollowForm scope={scope} storeName={storeName} /></div>
    <div className="mt-8 overflow-hidden rounded-2xl border border-brand-line bg-white"><CommunityReplies postId={post.id} storeScope={scope} /></div>
  </article>;
}
