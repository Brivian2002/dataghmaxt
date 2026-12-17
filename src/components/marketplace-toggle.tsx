"use client";

import { useState } from "react";

export function MarketplaceToggle({ initialEnabled, bloggerConfigured }: { initialEnabled: boolean; bloggerConfigured: boolean }) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function toggle() {
    setBusy(true); setMessage("");
    const next = !enabled;
    const res = await fetch("/api/admin/marketplace", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: next }) });
    const data = await res.json();
    if (res.ok) { setEnabled(Boolean(data.enabled)); setMessage(next ? "Marketplace is live on the main and reseller storefronts." : "Marketplace hidden from storefronts."); }
    else setMessage(data.error ?? "Could not update marketplace.");
    setBusy(false);
  }
  return <div className="admin-card max-w-2xl p-6"><div className="flex flex-wrap items-center justify-between gap-4"><div><p className="text-lg font-extrabold text-white">Marketplace visibility</p><p className="mt-1 text-sm text-slate-400">One switch controls the marketplace on the admin storefront and all reseller storefronts.</p></div><button onClick={toggle} disabled={busy} className={enabled ? "btn-gold" : "btn-outline-dark"}>{busy ? "Saving…" : enabled ? "Marketplace ON" : "Marketplace OFF"}</button></div><div className="mt-5 rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-slate-300"><p className="font-bold text-white">Blogger connection: <span className={bloggerConfigured ? "text-emerald-300" : "text-amber-300"}>{bloggerConfigured ? "configured" : "not configured"}</span></p><p className="mt-1 text-xs leading-relaxed">Each Blogger post should include lines such as <strong>Price: GHS 50</strong> and <strong>WhatsApp: 024 123 4567</strong>. Seller numbers stay hidden; customers only see a WhatsApp action button.</p></div>{message ? <p className="mt-4 text-sm font-semibold text-brand-goldLight">{message}</p> : null}</div>;
}
