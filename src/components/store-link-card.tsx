"use client";

import { useState } from "react";

/**
 * Storefront link card on the reseller dashboard (spec section 9):
 * public Store URL, one-click copy and WhatsApp share.
 */
export function StoreLinkCard({ username, storeName, code }: { username: string; storeName: string; code: string }) {
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);

  // Resolve the public origin on the client so preview/production domains both work.
  if (!origin && typeof window !== "undefined") setOrigin(window.location.origin);
  const storeUrl = `${origin || "https://dataghmart.com"}/${username}`;
  const shareText = encodeURIComponent(
    `Buy affordable MTN, Telecel and AirtelTigo data bundles on ${storeName} - non-expiry, delivered fast: ${storeUrl}`
  );

  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(storeUrl);
    } catch {
      const el = document.createElement("textarea");
      el.value = storeUrl;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <section className="admin-card min-w-0 p-3.5 sm:p-4" aria-label="Your public storefront">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-extrabold text-white sm:text-sm">Your storefront</p>
          <p className="mt-1 truncate text-xs font-semibold text-brand-goldLight sm:text-sm">{storeUrl}</p>
          <p className="mt-1 text-[10px] text-slate-500">Referral code <span className="font-bold text-slate-300">{code}</span></p>
        </div>
        <span className="chip shrink-0 bg-brand-gold/15 px-2.5 text-[10px] font-bold text-brand-goldLight">{username}</span>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button onClick={copyUrl} className="btn-outline-dark btn-sm">{copied ? "Copied ✓" : "Copy link"}</button>
        <a href={`https://wa.me/?text=${shareText}`} target="_blank" rel="noopener noreferrer" className="btn-outline-dark btn-sm">WhatsApp</a>
        <a href={`/${username}`} target="_blank" rel="noopener noreferrer" className="btn-gold btn-sm">View store →</a>
      </div>
    </section>
  );
}
