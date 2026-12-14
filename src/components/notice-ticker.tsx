"use client";

import Link from "next/link";

export interface TickerItem {
  id: string;
  title: string;
  message: string;
  ctaLabel: string | null;
  ctaUrl: string | null;
}

/** Slim scrolling announcements bar under the header. */
export function NoticeTicker({ items }: { items: TickerItem[] }) {
  if (!items.length) return null;
  const doubled = [...items, ...items];
  return (
    <div className="ticker-wrap overflow-hidden border-b border-brand-gold/30 bg-gradient-to-r from-brand-navy via-[#1d3350] to-brand-navy">
      <div className="ticker-track py-2">
        {doubled.map((item, i) => (
          <span key={`${item.id}-${i}`} className="mx-6 inline-flex items-center gap-2 whitespace-nowrap text-xs font-semibold text-white/90">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#FFC400" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1Z" /><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M18.5 5.5a9.5 9.5 0 0 1 0 13" /></svg>
            <span className="text-brand-goldLight">{item.title}</span>
            <span className="hidden text-white/70 sm:inline">- {item.message}</span>
            {item.ctaUrl && item.ctaLabel ? (
              item.ctaUrl.startsWith("/") ? (
                <Link href={item.ctaUrl} className="font-bold text-brand-gold underline underline-offset-2 hover:text-brand-yellow">{item.ctaLabel}</Link>
              ) : (
                <a href={item.ctaUrl} target="_blank" rel="noopener noreferrer" className="font-bold text-brand-gold underline underline-offset-2 hover:text-brand-yellow">{item.ctaLabel}</a>
              )
            ) : null}
            <span className="ml-2 text-white/30">•</span>
          </span>
        ))}
      </div>
    </div>
  );
}
