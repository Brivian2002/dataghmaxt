"use client";

import { useEffect, useState } from "react";

type WalletSnapshot = { checkedAt: string; walletBalance: number | null; withdrawableBalance: number | null; currency: string };
const money = (amount: number | null, currency = "GHS") => amount === null ? "Not reported" : `${currency} ${amount.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function AdminDeveloperWallet() {
  const [snapshot, setSnapshot] = useState<WalletSnapshot | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function refresh() {
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/developer-wallet", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "DataMart balance is unavailable");
      setSnapshot(data);
    } catch (e) { setError(e instanceof Error ? e.message : "DataMart balance is unavailable"); }
    finally { setBusy(false); }
  }
  useEffect(() => { void refresh(); }, []);
  return <section className="admin-card p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.15em] text-brand-goldLight">Admin only · DataMart API</p><h2 className="mt-1 font-extrabold text-white">Developer wallet</h2><p className="mt-1 text-xs text-slate-400">Live balance from the DataMart API. Reseller earnings remain in their separate platform ledger.</p></div><button onClick={() => void refresh()} disabled={busy} className="btn-outline-dark btn-sm">{busy ? "Checking…" : snapshot ? "Refresh balance" : "Check balance"}</button></div>
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4"><p className="text-xs text-slate-400">API wallet balance</p><p className="mt-1 text-xl font-extrabold text-white">{money(snapshot?.walletBalance ?? null, snapshot?.currency)}</p></div>
      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4"><p className="text-xs text-slate-400">Withdrawable earnings reported by API</p><p className="mt-1 text-xl font-extrabold text-white">{money(snapshot?.withdrawableBalance ?? null, snapshot?.currency)}</p></div>
    </div>
    {error ? <p role="alert" className="mt-3 text-xs text-rose-300">{error}</p> : null}
    {snapshot ? <p className="mt-3 text-[11px] text-slate-500">Updated {new Date(snapshot.checkedAt).toLocaleString("en-GB")}. The purchase wallet and earnings/withdrawal balances are not interchangeable. This screen reads balances only; it does not initiate a transfer.</p> : <p className="mt-3 text-[11px] text-slate-500">Check live balance. Transfer-to-wallet is not enabled because the documented integration in this project does not include a verified MoMo top-up or balance-transfer endpoint.</p>}
  </section>;
}
