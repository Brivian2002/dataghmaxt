"use client";

import { useEffect, useState } from "react";
import type { MarketplaceItem } from "@/lib/marketplace";
import Link from "next/link";

type DialogState = { kind: "details" | "image"; item: MarketplaceItem } | null;

function displayPrice(raw: string) {
  const value = raw.trim().replace(/^(?:GHS|GHC)\s*/i, "");
  const numeric = Number(value.replace(/,/g, ""));
  return value && Number.isFinite(numeric) ? `GHC ${numeric.toLocaleString("en-GH", { maximumFractionDigits: 2 })}` : raw;
}

export function MarketplaceSection({ items, storeName = "DataGHmart", pageHref = "/marketplace" }: { items: MarketplaceItem[]; storeName?: string; pageHref?: string }) {
  const [dialog, setDialog] = useState<DialogState>(null);
  useEffect(() => {
    if (!dialog) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setDialog(null); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dialog]);

  if (!items.length) return null;
  function productUrl(item: MarketplaceItem) {
    const origin = typeof window === "undefined" ? "" : window.location.origin;
    return `${origin}${pageHref.replace(/\/$/, "")}#product-${encodeURIComponent(item.id)}`;
  }
  function whatsappUrl(item: MarketplaceItem) {
    const message = `Hello, I am interested in purchasing ${item.title} listed on ${storeName} for ${displayPrice(item.price)}. Is this product currently available? Product page: ${productUrl(item)}`;
    return `https://wa.me/${item.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(message)}`;
  }

  return (
    <section id="marketplace" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="section-eyebrow">Marketplace</p><h2 className="mt-1 text-2xl font-extrabold text-brand-navy sm:text-3xl">Products from the community</h2><p className="mt-2 text-sm text-brand-muted">Browse products and contact sellers directly on WhatsApp.</p></div>
        <Link href={pageHref} className="chip bg-brand-gold/15 text-brand-goldHover hover:bg-brand-gold/25">{items.length} listings · View all</Link>
      </div>
      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => <article id={`product-${item.id}`} key={item.id} className="card flex min-w-0 flex-col overflow-hidden">
          {item.imageUrl ? <button type="button" onClick={() => setDialog({ kind: "image", item })} className="group relative block h-48 w-full overflow-hidden bg-brand-cloud text-left" aria-label={`Enlarge image of ${item.title}`}><img src={item.imageUrl} alt={item.title} className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.03]" loading="lazy" /><span className="absolute bottom-3 right-3 rounded-full bg-brand-navy/85 px-3 py-1.5 text-xs font-bold text-white">View image</span></button> : <div className="flex h-28 items-center justify-center bg-brand-cloud text-sm font-bold text-brand-muted">Product listing</div>}
          <div className="flex flex-1 flex-col p-5"><h3 className="font-extrabold text-brand-navy">{item.title}</h3><p className="mt-2 text-lg font-black text-brand-goldHover">{displayPrice(item.price)}</p><p className="mt-1 text-xs font-semibold text-brand-muted">Seller: {item.seller || "Community seller"}</p><p className="mt-3 line-clamp-3 text-sm leading-relaxed text-brand-muted">{item.description}</p><div className="mt-auto grid grid-cols-2 gap-2 pt-5"><button type="button" onClick={() => setDialog({ kind: "details", item })} className="btn-outline w-full">View</button><a href={whatsappUrl(item)} target="_blank" rel="noopener noreferrer" aria-label={`Buy ${item.title} on WhatsApp`} className="btn-gold flex w-full items-center justify-center">Buy Now</a></div></div>
        </article>)}
      </div>

      {dialog ? <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialog(null); }}>
        {dialog.kind === "image" && dialog.item.imageUrl ? <div role="dialog" aria-modal="true" aria-label={`${dialog.item.title} image preview`} className="relative max-h-[90vh] max-w-[min(96vw,1100px)]"><button type="button" onClick={() => setDialog(null)} aria-label="Close image preview" className="absolute -right-2 -top-2 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white text-2xl font-bold text-brand-navy shadow-lg">×</button><img src={dialog.item.imageUrl} alt={dialog.item.title} className="max-h-[90vh] max-w-full rounded-2xl object-contain" /></div> : <div role="dialog" aria-modal="true" aria-labelledby="marketplace-product-title" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white shadow-2xl">
          <div className="flex items-start justify-between gap-4 border-b border-brand-line p-5 sm:p-6"><div><p className="section-eyebrow">Marketplace product</p><h2 id="marketplace-product-title" className="mt-1 text-xl font-extrabold text-brand-navy sm:text-2xl">{dialog.item.title}</h2><p className="mt-1 text-sm text-brand-muted">Sold by {dialog.item.seller || "Community seller"}</p></div><button type="button" onClick={() => setDialog(null)} aria-label="Close product details" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-cloud text-xl font-bold text-brand-navy">×</button></div>
          {dialog.item.imageUrl ? <button type="button" onClick={() => setDialog({ kind: "image", item: dialog.item })} className="block w-full bg-brand-cloud" aria-label="Open larger product image"><img src={dialog.item.imageUrl} alt={dialog.item.title} className="max-h-[42vh] w-full object-contain" /></button> : null}
          <div className="p-5 sm:p-6"><div className="flex flex-wrap items-center justify-between gap-3"><span className="text-sm font-semibold text-brand-muted">Price</span><strong className="text-2xl font-black text-brand-goldHover">{displayPrice(dialog.item.price)}</strong></div><p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-brand-muted">{dialog.item.description || "Contact the seller for product details."}</p><p className="mt-4 rounded-xl bg-brand-cloud p-3 text-xs text-brand-muted">Availability: confirm with the seller before purchase. WhatsApp opens a chat with a prefilled enquiry; no image is attached automatically.</p><a href={whatsappUrl(dialog.item)} target="_blank" rel="noopener noreferrer" className="btn-gold mt-5 w-full">BUY NOW ON WHATSAPP</a></div>
        </div>}
      </div> : null}
    </section>
  );
}
