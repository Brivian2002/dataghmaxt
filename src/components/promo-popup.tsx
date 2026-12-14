"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export interface PinnedAd {
  id: string;
  title: string;
  message: string;
  imageUrl: string | null;
  ctaLabel: string | null;
  ctaUrl: string | null;
}

/** Pinned ad popup - shown once per visitor session (datamart-style promo card). */
export function PromoPopup({ ad }: { ad: PinnedAd | null }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!ad) return;
    const key = `dgh-promo-popup-${ad.id}`;
    const last = Number(window.sessionStorage.getItem(key) ?? 0);
    if (Date.now() - last < 12 * 60 * 60 * 1000) return;
    const timer = window.setTimeout(() => setOpen(true), 1200);
    return () => window.clearTimeout(timer);
  }, [ad]);

  if (!ad || !open) return null;

  function dismiss() {
    window.sessionStorage.setItem(`dgh-promo-popup-${ad!.id}`, String(Date.now()));
    setOpen(false);
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-brand-navy/60 p-4 backdrop-blur-sm sm:items-center"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) dismiss();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="promo-popup-title"
        className="w-full max-w-sm overflow-hidden rounded-3xl bg-white shadow-2xl animate-fadeUp"
      >
        {ad.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={ad.imageUrl} alt={ad.title} className="h-44 w-full object-cover" />
        ) : (
          <div className="gradient-gold px-6 py-5">
            <p className="chip bg-white/25 text-brand-navy">Special offer</p>
            <h2 id="promo-popup-title" className="mt-2 text-xl font-extrabold text-brand-navy">{ad.title}</h2>
          </div>
        )}
        <div className="p-6">
          {ad.imageUrl ? <h2 id="promo-popup-title" className="text-xl font-extrabold text-brand-navy">{ad.title}</h2> : null}
          <p className="mt-2 text-sm leading-relaxed text-brand-muted">{ad.message}</p>
          <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
            {ad.ctaUrl && ad.ctaLabel ? (
              ad.ctaUrl.startsWith("/") ? (
                <Link href={ad.ctaUrl} onClick={dismiss} className="btn-gold flex-1">{ad.ctaLabel}</Link>
              ) : (
                <a href={ad.ctaUrl} target="_blank" rel="noopener noreferrer" onClick={dismiss} className="btn-gold flex-1">{ad.ctaLabel}</a>
              )
            ) : (
              <Link href="/buy" onClick={dismiss} className="btn-gold flex-1">Browse bundles</Link>
            )}
            <button type="button" onClick={dismiss} className="btn-outline flex-1">Maybe later</button>
          </div>
        </div>
      </section>
    </div>
  );
}
