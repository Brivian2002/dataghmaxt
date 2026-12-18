"use client";

import { useEffect, useState } from "react";

type Snapshot = { checkedAt: string; storeName: string; availableMinor: number; pendingMinor: number };
const money = (minor: number | null) => minor === null ? "—" : `GHS ${(minor / 100).toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function AdminAgentEarnings() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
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
    {snapshot ? <p className="mt-2 text-[10px] text-slate-500">Updated {new Date(snapshot.checkedAt).toLocaleTimeString("en-GB")}</p> : null}
  </section>;
}
