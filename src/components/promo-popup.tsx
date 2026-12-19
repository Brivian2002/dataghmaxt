"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

export interface PromoPopupItem {
  id: string;
  kind: string;
  title: string;
  message: string;
  imageUrl: string | null;
  ctaLabel: string | null;
  ctaUrl: string | null;
  accent: string;
}

const DISMISS_KEY = "dgh-promo-popup-dismissed-v1";
const HERO_TONES: Record<string, string> = {
  navy: "from-brand-navy to-[#1d3350] text-white",
  success: "from-emerald-500 to-emerald-700 text-white",
  info: "from-blue-500 to-blue-700 text-white",
  gold: "from-brand-yellow to-brand-gold text-brand-navy",
};

/** Centered first-visit popup for active ads and announcements. */
export function PromoPopup({ items }: { items: PromoPopupItem[] }) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const campaignKey = items.map((item) => item.id).join("|");

  useEffect(() => {
    if (!campaignKey) return;
    try {
      if (window.sessionStorage.getItem(DISMISS_KEY) === "1") return;
    } catch {
      // Continue showing the popup if this browser blocks session storage.
    }
    const timer = window.setTimeout(() => setOpen(true), 450);
    return () => window.clearTimeout(timer);
  }, [campaignKey]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
      if (event.key === "ArrowRight" && items.length > 1) setActiveIndex((index) => (index + 1) % items.length);
      if (event.key === "ArrowLeft" && items.length > 1) setActiveIndex((index) => (index - 1 + items.length) % items.length);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, items.length]);

  function dismiss() {
    try {
      window.sessionStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // The popup still closes for this render when storage is unavailable.
    }
    setOpen(false);
  }

  if (!items.length || !open) return null;
  const item = items[activeIndex] ?? items[0];
  const isAnnouncement = item.kind === "announcement";
  const heroTone = HERO_TONES[item.accent] ?? HERO_TONES.gold;
  const titleId = `promo-popup-title-${item.id}`;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-brand-navy/65 p-3 backdrop-blur-sm sm:p-5"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) dismiss();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex aspect-square max-h-[88vh] w-full max-w-sm flex-col overflow-hidden rounded-3xl bg-white shadow-2xl animate-fadeUp"
      >
        <header className={`relative h-[42%] shrink-0 overflow-hidden bg-gradient-to-br ${heroTone}`}>
          {item.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
          ) : null}
          <div className={`absolute inset-0 ${item.imageUrl ? "bg-gradient-to-t from-brand-navy/90 via-brand-navy/20 to-transparent" : "bg-black/5"}`} />
          <button
            type="button"
            onClick={dismiss}
            autoFocus
            aria-label="Close promotion"
            className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-xl font-bold leading-none text-brand-navy shadow-md transition hover:bg-white"
          >
            ×
          </button>
          <div className="absolute inset-x-5 bottom-4 z-[1]">
            <span className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider ${item.imageUrl ? "bg-white/20 text-white" : "bg-white/70 text-brand-navy"}`}>
              {isAnnouncement ? "Announcement" : "Special offer"}
            </span>
            <h2 id={titleId} className="mt-2 line-clamp-2 text-xl font-extrabold leading-tight">{item.title}</h2>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col px-5 pb-4 pt-3">
          <p className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed text-brand-muted">{item.message}</p>
          <div className="mt-3 flex shrink-0 gap-2">
            {item.ctaUrl && item.ctaLabel ? (
              item.ctaUrl.startsWith("/") ? (
                <Link href={item.ctaUrl} onClick={dismiss} className="btn-gold flex-1 justify-center">{item.ctaLabel}</Link>
              ) : (
                <a href={item.ctaUrl} target="_blank" rel="noopener noreferrer" onClick={dismiss} className="btn-gold flex-1 justify-center">{item.ctaLabel}</a>
              )
            ) : (
              <Link href="/buy" onClick={dismiss} className="btn-gold flex-1 justify-center">Browse bundles</Link>
            )}
            <button type="button" onClick={dismiss} className="btn-outline flex-1 justify-center">Close</button>
          </div>
          {items.length > 1 ? (
            <div className="mt-3 flex shrink-0 items-center justify-between text-xs font-bold text-brand-muted">
              <button type="button" onClick={() => setActiveIndex((index) => (index - 1 + items.length) % items.length)} className="rounded-lg px-2 py-1 hover:bg-brand-cloud">Previous</button>
              <span aria-live="polite">{activeIndex + 1} of {items.length}</span>
              <button type="button" onClick={() => setActiveIndex((index) => (index + 1) % items.length)} className="rounded-lg px-2 py-1 hover:bg-brand-cloud">Next</button>
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
