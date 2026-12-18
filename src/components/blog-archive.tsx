import Link from "next/link";
import type { BlogItem } from "@/lib/marketplace";
import { BlogFollowForm } from "@/components/blog-follow-form";

function initials(name?: string) {
  const parts = (name || "DataGHmart").trim().split(/\s+/).filter(Boolean);
  return parts.length > 1 ? `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase() : (parts[0] || "D").slice(0, 2).toUpperCase();
}
function dateLabel(value: string) {
  if (!value) return "Recently published";
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "Recently published" : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function BlogArchive({ posts, scope, storeName = "DataGHmart" }: { posts: BlogItem[]; scope: string; storeName?: string }) {
  return <main className="mx-auto min-h-[50vh] max-w-6xl px-4 pb-14 pt-10 sm:pt-14">
    <header className="mb-9 max-w-3xl sm:mb-12">
      <p className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-brand-goldHover">From the journal</p>
      <h1 className="mt-3 font-serif text-4xl font-semibold leading-tight tracking-tight text-brand-navy sm:text-5xl">Stories &amp; connectivity.</h1>
      <p className="mt-4 max-w-2xl text-base leading-relaxed text-brand-muted">Practical data advice, Ghanaian digital life, and the stories behind staying connected.</p>
    </header>

    {posts.length ? <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {posts.map((post) => <article key={post.id} className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-brand-line bg-white shadow-card transition duration-200 hover:-translate-y-1 hover:shadow-pop">
        <Link href={post.url} className="block aspect-[1.62] overflow-hidden bg-brand-cloud" aria-label={`Read ${post.title}`}>
          {post.imageUrl ? <img src={post.imageUrl} alt={post.title} className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]" loading="lazy" /> : <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-brand-gold/20 via-brand-cloud to-brand-navy/10"><span className="font-serif text-5xl font-semibold text-brand-navy/35">{initials(storeName)}</span></div>}
        </Link>
        <div className="flex flex-1 flex-col p-5 sm:p-6">
          <p className="text-[11px] font-semibold tracking-wide text-brand-muted">{dateLabel(post.published)} <span className="px-1.5 text-brand-goldHover">·</span> {initials(post.author || storeName)}</p>
          <h2 className="mt-3 font-serif text-xl font-semibold leading-snug text-brand-navy"><Link href={post.url} className="transition-colors hover:text-brand-goldHover">{post.title}</Link></h2>
          <p className="mt-3 line-clamp-3 flex-1 text-sm leading-relaxed text-brand-muted">{post.excerpt || "Read the latest from this journal."}</p>
          <Link href={post.url} className="mt-5 inline-flex items-center gap-2 text-sm font-extrabold text-brand-navy hover:text-brand-goldHover">Read article <span aria-hidden="true" className="transition-transform group-hover:translate-x-1">→</span></Link>
        </div>
      </article>)}
    </div> : <div className="rounded-2xl border border-dashed border-brand-line bg-white p-10 text-center"><p className="font-serif text-2xl font-semibold text-brand-navy">The journal is ready for its first story.</p><p className="mt-2 text-sm text-brand-muted">Check back soon for new articles from {storeName}.</p></div>}
    <BlogFollowForm scope={scope} storeName={storeName} />
  </main>;
}
