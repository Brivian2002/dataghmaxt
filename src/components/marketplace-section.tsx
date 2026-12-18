import type { MarketplaceItem } from "@/lib/marketplace";
import Link from "next/link";

export function MarketplaceSection({ items, storeName = "DataGHmart", pageHref = "/marketplace" }: { items: MarketplaceItem[]; storeName?: string; pageHref?: string }) {
  if (!items.length) return null;
  return (
    <section id="marketplace" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="section-eyebrow">Marketplace</p><h2 className="mt-1 text-2xl font-extrabold text-brand-navy sm:text-3xl">Products from the community</h2><p className="mt-2 text-sm text-brand-muted">Browse an item and message the seller directly on WhatsApp.</p></div>
        <Link href={pageHref} className="chip bg-brand-gold/15 text-brand-goldHover hover:bg-brand-gold/25">{items.length} listings · View all</Link>
      </div>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => <article key={item.id} className="card flex flex-col overflow-hidden"><div className="flex-1">{item.imageUrl ? <img src={item.imageUrl} alt={item.title} className="h-44 w-full object-cover" loading="lazy" /> : null}<div className="p-5"><div className="flex items-start justify-between gap-3"><h3 className="font-extrabold text-brand-navy">{item.title}</h3><span className="shrink-0 rounded-full bg-brand-gold/15 px-2.5 py-1 text-xs font-extrabold text-brand-goldHover">{item.price}</span></div><p className="mt-3 text-sm leading-relaxed text-brand-muted">{item.description}</p></div></div><div className="px-5 pb-5"><a href={`https://wa.me/${item.whatsapp}?text=${encodeURIComponent(`Hello, I saw ${item.title} on ${storeName}. Is it available at ${item.price}?`)}`} target="_blank" rel="noopener noreferrer" className="btn-gold w-full">Ask seller on WhatsApp</a></div></article>)}
      </div>
    </section>
  );
}
