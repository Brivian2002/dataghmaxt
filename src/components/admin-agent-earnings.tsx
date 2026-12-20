"use client";

import { useEffect, useState } from "react";

type Snapshot = { checkedAt: string; storeName: string; availableMinor: number; pendingMinor: number };
const money = (minor: number | null) => minor === null ? "—" : `GHS ${(minor / 100).toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function AdminAgentEarnings() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [repairing, setRepairing] = useState(false);
  const [repairNotice, setRepairNotice] = useState("");
  async function refresh() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/agent-earnings", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Balance unavailable");
      setSnapshot(data);
    } catch (e) { setError(e instanceof Error ? e.message : "Balance unavailable"); }
    finally { setBusy(false); }
  }
  useEffect(() => { void refresh(); }, []);
  async function repairProfits() {
    if (repairing) return;
    setRepairing(true); setRepairNotice("");
    try {
      const response = await fetch("/api/admin/agent-earnings", { method: "POST" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Profit repair failed");
      const repaired = data.missingProfitRepair?.repaired ?? 0;
      const paystackVerified = data.paystackVerification?.verified ?? 0;
      const storeVerified = data.storeSync?.verified ?? 0;
      const verified = paystackVerified + storeVerified;
      const checked = (data.paystackVerification?.checked ?? 0) + (data.storeSync?.checked ?? 0);
      setRepairNotice(repaired || verified || checked
        ? `Recovery complete: checked ${checked} payment${checked === 1 ? "" : "s"}; verified ${verified} (${paystackVerified} Paystack, ${storeVerified} store); repaired ${repaired} profit credit${repaired === 1 ? "" : "s"}.`
        : "Recovery complete: no pending payments or missing reseller profits found.");
    } catch (e) { setRepairNotice(e instanceof Error ? e.message : "Profit repair failed"); }
    finally { setRepairing(false); }
  }
  return <section className="admin-card p-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-brand-goldLight">{snapshot?.storeName ?? "DataMart"}</p><h2 className="mt-1 text-base font-extrabold text-white">Agent earnings</h2></div>
      <button onClick={() => void refresh()} disabled={busy} className="btn-outline-dark btn-sm">{busy ? "Loading…" : "Refresh"}</button>
    </div>
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
      <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5"><p className="text-[11px] text-slate-400">Available to withdraw</p><p className="mt-1 text-xl font-extrabold text-white">{money(snapshot?.availableMinor ?? null)}</p></div>
      <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5"><p className="text-[11px] text-slate-400">Pending</p><p className="mt-1 text-xl font-extrabold text-white">{money(snapshot?.pendingMinor ?? null)}</p></div>
    </div>
    {error ? <p role="alert" className="mt-2 text-xs text-rose-300">{error}</p> : null}
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-brand-gold/20 bg-brand-gold/5 p-3">
      <div><p className="text-xs font-bold text-white">Reseller profit recovery</p><p className="mt-1 text-[11px] text-slate-400">Sync payments and repair missing verified-payment credits across all resellers, independent of supplier delivery.</p></div>
      <button type="button" onClick={() => void repairProfits()} disabled={repairing} className="btn-gold btn-sm">{repairing ? "Recovering…" : "Repair reseller profits"}</button>
    </div>
    {repairNotice ? <p role="status" className="mt-2 text-xs font-semibold text-slate-300">{repairNotice}</p> : null}
    {snapshot ? <p className="mt-2 text-[10px] text-slate-500">Updated {new Date(snapshot.checkedAt).toLocaleTimeString("en-GB")}</p> : null}
  </section>;
}
