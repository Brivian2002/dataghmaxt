"use client";
import { useState } from "react";

export function MarketplaceToggle({ initialEnabled }: { initialEnabled: boolean }) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function toggle() {
    setBusy(true);
    const next = !enabled;
    try {
      const res = await fetch("/api/admin/marketplace", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: next }) });
      const data = await res.json();
      if (res.ok) { setEnabled(Boolean(data.enabled)); setMessage("Saved"); }
      else setMessage(data.error ?? "Could not save");
    } catch { setMessage("Could not save"); }
    finally { setBusy(false); }
  }
  return <div className="admin-card max-w-3xl p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="font-extrabold text-white">Legacy Blogger imports</p><p className="text-xs text-slate-400">Native products publish to their store immediately; this switch controls older Blogger-sourced listings.</p></div>
      <button onClick={toggle} disabled={busy} className={enabled ? "btn-gold btn-sm" : "btn-outline-dark btn-sm"}>{busy ? "Saving…" : enabled ? "ON" : "OFF"}</button>
    </div>
    <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/10 pt-3 text-xs">
      <span className="text-slate-400">Optional sync <b className="text-brand-goldLight">Blogger · server-side</b></span>
      <span className="text-slate-500">Posts are saved to DataGHmart first. Blogger sync is attempted when OAuth settings are configured.</span>
      {message ? <span className="text-brand-goldLight">{message}</span> : null}
    </div>
  </div>;
}
