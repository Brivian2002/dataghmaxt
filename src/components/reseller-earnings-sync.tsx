"use client";

import { useState } from "react";

export function ResellerEarningsSync() {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function sync() {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const response = await fetch("/api/reseller/earnings", { method: "POST" });
      const data = await response.json();
      if (!response.ok) {
        setNotice(data.error ?? "Profit sync failed");
        return;
      }
      const repaired = data.missingProfitRepair?.repaired ?? 0;
      const verified = data.storeSync?.verified ?? 0;
      setNotice(repaired || verified
        ? `Sync complete: ${repaired} missing profit credit${repaired === 1 ? "" : "s"} repaired${verified ? `, ${verified} payment${verified === 1 ? "" : "s"} verified` : ""}.`
        : "Sync complete: no missing reseller profits were found.");
      window.setTimeout(() => window.location.reload(), 900);
    } catch {
      setNotice("Profit sync failed. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-gold/25 bg-brand-gold/10 p-4">
    <div>
      <p className="text-sm font-bold text-white">Missing profits?</p>
      <p className="mt-1 text-xs text-slate-300">Sync recent payment confirmations and repair any completed sale not yet credited.</p>
    </div>
    <div className="flex items-center gap-3">
      <button type="button" onClick={() => void sync()} disabled={busy} className="rounded-xl bg-brand-gold px-4 py-2.5 text-sm font-extrabold text-brand-navy transition hover:bg-brand-goldHover disabled:cursor-not-allowed disabled:opacity-60">
        {busy ? "Syncing…" : "Sync profits now"}
      </button>
      {notice ? <span role="status" className="text-xs font-semibold text-slate-200">{notice}</span> : null}
    </div>
  </div>;
}
