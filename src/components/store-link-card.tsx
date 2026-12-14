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
    <div className="card border-l-4 border-l-brand-gold p-5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="font-bold text-brand-navy">Your public storefront</p>
          <p className="mt-1 break-all text-sm font-semibold text-brand-goldHover">{storeUrl}</p>
          <p className="mt-1 text-xs text-brand-muted">
            Customers who buy here are linked to you automatically (agent code <span className="font-bold">{code}</span> is applied at checkout
            and hidden from them).
          </p>
        </div>
        <span className="chip shrink-0 bg-brand-gold/15 font-bold text-brand-goldHover">{username}</span>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button onClick={copyUrl} className="btn-outline btn-sm">{copied ? "Copied ✓" : "Copy URL"}</button>
        <a href={`https://wa.me/?text=${shareText}`} target="_blank" rel="noopener noreferrer" className="btn-outline btn-sm">Share on WhatsApp</a>
        <a href={`/${username}`} target="_blank" rel="noopener noreferrer" className="btn-gold btn-sm">Open storefront →</a>
      </div>
    </div>
  );
}
