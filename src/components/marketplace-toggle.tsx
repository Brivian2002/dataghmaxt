"use client";
import { useState } from "react";

export function MarketplaceToggle({ initialEnabled, bloggerConfigured }: { initialEnabled: boolean; bloggerConfigured: boolean }) {
  const [enabled, setEnabled] = useState(initialEnabled); const [busy, setBusy] = useState(false); const [message, setMessage] = useState("");
  async function toggle() { setBusy(true); const next = !enabled; const res = await fetch("/api/admin/marketplace", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: next }) }); const data = await res.json(); if (res.ok) { setEnabled(Boolean(data.enabled)); setMessage("Saved"); } else setMessage(data.error ?? "Could not save"); setBusy(false); }
  return <div className="admin-card max-w-3xl p-4 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-extrabold text-white">Marketplace</p><p className="text-xs text-slate-400">Main and reseller storefront visibility</p></div><button onClick={toggle} disabled={busy} className={enabled ? "btn-gold btn-sm" : "btn-outline-dark btn-sm"}>{busy ? "Saving…" : enabled ? "ON" : "OFF"}</button></div><div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/10 pt-3 text-xs"><span className="text-slate-400">Blogger OAuth <b className={bloggerConfigured ? "text-emerald-300" : "text-amber-300"}>{bloggerConfigured ? "connected" : "not configured"}</b></span>{message ? <span className="text-brand-goldLight">{message}</span> : null}</div></div>;
}
