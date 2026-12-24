"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { HealthPill, StatCard } from "@/components/ui";
import { formatGHS } from "@/lib/money";

type Snapshot = {
  id: string;
  depositMinor: number;
  earningsAvailableMinor: number;
  earningsPendingMinor: number;
  capturedAt: string;
};

type SupplierWallet = {
  id: string;
  displayName: string;
  internalCode: string;
  storeType: string;
  healthStatus: string;
  enabled: boolean;
  latest: Snapshot | null;
  history: Snapshot[];
};

export function AdminWalletLive({ initialWallets }: { initialWallets: SupplierWallet[] }) {
  const [wallets, setWallets] = useState(initialWallets);
  const [refreshing, setRefreshing] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [supplierErrors, setSupplierErrors] = useState<Record<string, string>>({});
  const refreshInProgress = useRef(false);

  const refresh = useCallback(async () => {
    if (refreshInProgress.current) return;
    refreshInProgress.current = true;
    setRefreshing(true);
    setRefreshError(null);
    try {
      const response = await fetch("/api/admin/wallets/refresh", { method: "POST", cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "Unable to refresh supplier balances.");
      const checkedAt = String(payload.checkedAt ?? new Date().toISOString());
      setLastCheckedAt(checkedAt);
      const errors: Record<string, string> = {};
      const updates = new Map<string, Snapshot>();
      for (const result of payload.results ?? []) {
        if (result.ok && result.snapshot) updates.set(result.supplierId, result.snapshot);
        else if (!result.ok) errors[result.supplierId] = result.error ?? "Live balance unavailable.";
      }
      setSupplierErrors(errors);
      setWallets((current) => current.map((wallet) => {
        const next = updates.get(wallet.id);
        if (!next) return wallet;
        const history = [next, ...wallet.history.filter((item) => item.id !== next.id)].slice(0, 12);
        return { ...wallet, latest: next, history };
      }));
    } catch (error) {
      setRefreshError(error instanceof Error ? error.message : "Unable to refresh supplier balances.");
    } finally {
      refreshInProgress.current = false;
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 60_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  return (
    <div className="space-y-6">
      <div className="admin-card flex flex-col gap-3 border-l-4 border-l-brand-gold p-3.5 sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div className="min-w-0" aria-live="polite">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              {refreshing ? <span className="absolute inline-flex h-full w-full rounded-full bg-sky-300 opacity-60 motion-safe:animate-ping motion-reduce:animate-none" /> : null}
              <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${refreshing ? "bg-sky-300" : refreshError ? "bg-rose-300" : "bg-emerald-300"}`} />
            </span>
            <span className="text-xs font-bold uppercase tracking-wider text-white">{refreshing ? "Syncing balances" : "Auto-refresh · 60s"}</span>
            <span className="text-xs text-slate-400">{lastCheckedAt ? `Checked ${new Date(lastCheckedAt).toLocaleTimeString("en-GB")}` : "Waiting for first check"}</span>
          </div>
          {refreshError ? <p className="mt-1 text-xs text-red-300">{refreshError}</p> : null}
        </div>
        <button type="button" onClick={() => void refresh()} disabled={refreshing} className="btn-secondary inline-flex shrink-0 items-center justify-center gap-2 disabled:cursor-wait disabled:opacity-60">
          <svg className={`h-4 w-4 ${refreshing ? "motion-safe:animate-spin motion-reduce:animate-none" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5" /><path d="M5.6 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.4-3" /></svg>
          {refreshing ? "Refreshing" : "Refresh"}
        </button>
      </div>

      {wallets.length === 0 ? <p className="text-sm text-slate-400">No suppliers configured.</p> : null}

      {wallets.map((wallet) => (
        <section key={wallet.id}>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-extrabold text-white">{wallet.displayName}</h2>
            <span className="chip bg-brand-navy/10 text-slate-400">{wallet.storeType}</span>
            <HealthPill status={wallet.healthStatus} />
            {!wallet.enabled ? <span className="chip bg-white/5 text-slate-400">Disabled</span> : null}
            <span className={`ml-auto text-xs ${supplierErrors[wallet.id] ? "text-red-300" : "text-slate-500"}`}>
              {supplierErrors[wallet.id] ? `Refresh failed: ${supplierErrors[wallet.id]}` : wallet.latest ? `Snapshot ${new Date(wallet.latest.capturedAt).toLocaleString("en-GB")}` : "No snapshot yet"}
            </span>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label="Deposit funds" value={wallet.latest ? formatGHS(wallet.latest.depositMinor) : "—"} hint="Available for supplier dispatch" accent />
            <StatCard label="Earnings available" value={wallet.latest ? formatGHS(wallet.latest.earningsAvailableMinor) : "—"} hint="Supplier earnings ready" />
            <StatCard label="Earnings pending" value={wallet.latest ? formatGHS(wallet.latest.earningsPendingMinor) : "—"} hint="Pending supplier earnings" />
          </div>
          <div className="admin-card mt-4 overflow-x-auto">
            <table className="w-full min-w-[560px]">
              <thead className="border-b border-white/10 bg-white/5">
                <tr>
                  <th className="th">Captured</th>
                  <th className="th">Deposit</th>
                  <th className="th">Earnings available</th>
                  <th className="th">Earnings pending</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {wallet.history.map((snapshot) => (
                  <tr key={snapshot.id} className="hover:bg-white/5">
                    <td className="td text-xs">{new Date(snapshot.capturedAt).toLocaleString("en-GB")}</td>
                    <td className="td font-semibold">{formatGHS(snapshot.depositMinor)}</td>
                    <td className="td">{formatGHS(snapshot.earningsAvailableMinor)}</td>
                    <td className="td">{formatGHS(snapshot.earningsPendingMinor)}</td>
                  </tr>
                ))}
                {wallet.history.length === 0 ? <tr><td className="td text-slate-400" colSpan={4}>No snapshots yet.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
