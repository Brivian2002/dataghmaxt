"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BRAND } from "@/lib/brand";

type ResellerWidgetStore = { username: string; name: string; logoUrl: string | null; whatsapp: string | null; supportPhone: string | null };

/**
 * Floating WhatsApp support widget (chat + channel) shown on every public page.
 * Expands into a small support card with the two official contact routes.
 */
export function WhatsAppWidget({ store }: { store?: ResellerWidgetStore }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [teaser, setTeaser] = useState(false);

  useEffect(() => {
    const dismissedAt = Number(window.localStorage.getItem(`dgh-wa-teaser-dismissed-at:${store?.username ?? "main"}`) ?? 0);
    const timer = window.setTimeout(() => {
      if (Date.now() - dismissedAt > 24 * 60 * 60 * 1000) setTeaser(true);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [store?.username]);

  useEffect(() => {
    const close = () => { setOpen(false); setTeaser(false); };
    window.addEventListener("dgh:close-whatsapp", close);
    return () => window.removeEventListener("dgh:close-whatsapp", close);
  }, []);

  function dismissTeaser() {
    window.localStorage.setItem(`dgh-wa-teaser-dismissed-at:${store?.username ?? "main"}`, String(Date.now()));
    setTeaser(false);
  }

  const firstSegment = pathname.split("/").filter(Boolean)[0] ?? "";
  const reservedTopLevel = new Set([
    "about", "admin", "api", "blog", "buy", "contact", "login", "marketplace", "orders", "register", "reseller", "resellers", "track",
    "privacy", "terms", "refunds", "checkout", "payment", "pay", "webhooks", "cron", "products", "public", "auth",
  ]);
  const isResellerPath = firstSegment && !reservedTopLevel.has(firstSegment);
  if (!store && isResellerPath) return null;
  const displayName = store?.name ?? "DataGHmart Support";
  const whatsappDigits = (store?.whatsapp ?? "").replace(/\D/g, "");
  const chatUrl = store
    ? whatsappDigits ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(`Hello ${store.name}, I need help with an order.`)}` : "#"
    : `${BRAND.whatsappChatUrl}&text=${encodeURIComponent("Hello DataGHmart, I need help with a data bundle.")}`;

  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col items-end gap-3 sm:bottom-6 sm:right-6">
      {open ? (
        <div className="w-[19rem] overflow-hidden rounded-3xl border border-brand-line bg-white shadow-card animate-fadeUp sm:w-[21rem]">
          <div className="flex items-center gap-3 bg-[#075E54] px-5 py-4 text-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={store?.logoUrl || "/logo.jpg"} alt={store ? `${store.name} logo` : "DataGHmart"} className="h-11 w-11 rounded-full object-cover ring-2 ring-white/60" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-extrabold">{store ? `${displayName} Support` : displayName}</p>
              <p className="flex items-center gap-1.5 text-[11px] text-white/80">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                </span>
                {store ? "Store support · WhatsApp" : "Online - replies within minutes"}
              </p>
            </div>
            <button
              type="button"
              aria-label="Close chat options"
              onClick={() => setOpen(false)}
              className="rounded-full p-1.5 text-white/80 transition-colors hover:bg-white/10 hover:text-white"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
            </button>
          </div>

          <div className="space-y-2.5 px-4 py-4">
            <p className="rounded-2xl rounded-tl-md bg-brand-mist px-4 py-3 text-[13px] leading-relaxed text-brand-ink">
              {store ? `Hello! Need help choosing a bundle or tracking an order from ${displayName}? Send the store a WhatsApp message.` : "Hello! Need help choosing a bundle, tracking an order or becoming a reseller? We are one tap away."}
            </p>

            {store && !whatsappDigits ? <div className="rounded-2xl border border-brand-line bg-brand-mist px-4 py-3 text-xs leading-relaxed text-brand-muted">This store has not added a WhatsApp contact yet. Use the phone option below if available.</div> : <a
              href={chatUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={dismissTeaser}
              className="flex items-center gap-3 rounded-2xl border border-brand-line px-4 py-3 transition-colors hover:border-emerald-400 hover:bg-emerald-50"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#25D366]/15 text-emerald-600">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12.04 2a9.9 9.9 0 0 0-8.4 15.2L2 22l4.9-1.6A9.9 9.9 0 1 0 12.04 2Zm5.8 14.2c-.3.8-1.5 1.5-2.1 1.5-.6.1-1.3.1-2-.1a17 17 0 0 1-3.6-1.6 13.6 13.6 0 0 1-4-4.3c-.4-.7-.9-1.6-.9-2.5s.5-1.7.9-2c.3-.3.6-.4.9-.4h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.5.5c-.2.2-.3.4-.1.7a10.6 10.6 0 0 0 4.7 4.1c.3.1.5.1.7-.1l1.2-1.4c.2-.3.4-.3.7-.2l2.1 1c.3.2.5.3.6.4.1.3.1.9-.2 1.6Z"/></svg>
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-bold text-brand-navy">Chat with {store ? displayName : "us"} on WhatsApp</span>
                <span className="block text-xs text-brand-muted">{store?.whatsapp ?? BRAND.whatsapp} · orders, delivery &amp; support</span>
              </span>
            </a>}

            {!store ? <a
              href={BRAND.whatsappChannelUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={dismissTeaser}
              className="flex items-center gap-3 rounded-2xl border border-brand-line px-4 py-3 transition-colors hover:border-brand-gold hover:bg-brand-gold/10"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-gold/20 text-brand-goldHover">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11.5 21 3l-3.5 18-5.5-6-3 3v-4.5L14.5 8 6 12.5 3 11.5Z" /></svg>
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-bold text-brand-navy">Join our WhatsApp channel</span>
                <span className="block text-xs text-brand-muted">Price drops &amp; reseller deals every week</span>
              </span>
            </a> : null}

            <div className="flex gap-2.5 pt-1">
              {store?.supportPhone || !store ? <a href={`tel:${store?.supportPhone || BRAND.supportPhone}`} className="btn-outline btn-sm flex-1">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 2Z" /></svg>
                Call {store ? "store" : "us"}
              </a> : null}
              <Link href="/track" className="btn-outline btn-sm flex-1">Track order</Link>
            </div>
          </div>
        </div>
      ) : null}

      {teaser && !open ? (
        <div className="relative flex items-center gap-2 rounded-2xl border border-brand-line bg-white px-4 py-2.5 shadow-card animate-fadeUp">
          <button
            type="button"
            aria-label="Dismiss"
            onClick={dismissTeaser}
            className="absolute -right-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full border border-brand-line bg-white text-brand-muted shadow-sm hover:text-brand-navy"
          >
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
          <span className="text-sm font-semibold text-brand-navy">Need help? Chat with {store?.name ?? "us"}</span>
        </div>
      ) : null}

      <button
        type="button"
        aria-label="Open WhatsApp support"
        onClick={() => {
          window.dispatchEvent(new Event("dgh:close-customer-support"));
          setOpen((v) => !v);
          dismissTeaser();
        }}
        className="relative flex h-14 w-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-card transition-transform hover:scale-105 active:scale-95"
      >
        {!open ? <span className="absolute inset-0 animate-ping2 rounded-full bg-[#25D366]/60" aria-hidden="true" /> : null}
        {open ? (
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
        ) : (
          <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><path d="M12.04 2a9.9 9.9 0 0 0-8.4 15.2L2 22l4.9-1.6A9.9 9.9 0 1 0 12.04 2Zm5.8 14.2c-.3.8-1.5 1.5-2.1 1.5-.6.1-1.3.1-2-.1a17 17 0 0 1-3.6-1.6 13.6 13.6 0 0 1-4-4.3c-.4-.7-.9-1.6-.9-2.5s.5-1.7.9-2c.3-.3.6-.4.9-.4h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.5.5c-.2.2-.3.4-.1.7a10.6 10.6 0 0 0 4.7 4.1c.3.1.5.1.7-.1l1.2-1.4c.2-.3.4-.3.7-.2l2.1 1c.3.2.5.3.6.4.1.3.1.9-.2 1.6Z"/></svg>
        )}
      </button>
    </div>
  );
}
