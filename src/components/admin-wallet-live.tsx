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
    <div className="space-y-8">
      <div className="admin-card flex flex-col gap-3 border-l-4 border-l-brand-gold p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm text-slate-300">
          <span className="font-bold text-white">Live balance monitor.</span> DataMart deposit funds are fetched from the supplier when this page opens and every 60 seconds while it stays open. This is separate from reseller earnings and does not initiate a top-up.
          <p className="mt-1 text-xs text-slate-400">
            {lastCheckedAt ? `Last checked ${new Date(lastCheckedAt).toLocaleString("en-GB")}` : "Waiting for the first live check…"}
            {refreshError ? <span className="ml-2 text-red-300">{refreshError}</span> : null}
          </p>
        </div>
        <button type="button" onClick={() => void refresh()} disabled={refreshing} className="btn-secondary shrink-0 disabled:cursor-wait disabled:opacity-60">
          {refreshing ? "Checking…" : "Refresh balances"}
        </button>
      </div>

      <div className="admin-card border-l-4 border-l-brand-gold p-4 text-sm text-slate-400">
        <span className="font-bold text-white">Critical wallet rule:</span> deposit balances are never summed across stores for routing eligibility — an order must be payable from the selected store&apos;s OWN deposit balance (section 2.3).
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
              {supplierErrors[wallet.id] ? `Live refresh failed: ${supplierErrors[wallet.id]}` : wallet.latest ? `Balance captured ${new Date(wallet.latest.capturedAt).toLocaleString("en-GB")}` : "No live balance captured yet"}
            </span>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label="DataMart deposit balance" value={wallet.latest ? formatGHS(wallet.latest.depositMinor) : "—"} hint="Live supplier funds available for dispatch — not reseller earnings" accent />
            <StatCard label="Earnings available" value={wallet.latest ? formatGHS(wallet.latest.earningsAvailableMinor) : "—"} hint="Supplier earnings — separate from deposit funds" />
            <StatCard label="Earnings pending" value={wallet.latest ? formatGHS(wallet.latest.earningsPendingMinor) : "—"} hint="Pending supplier earnings; not spendable deposit funds" />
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
                {wallet.history.length === 0 ? (
                  <tr><td className="td text-slate-400" colSpan={4}>No snapshots yet — use Refresh balances to fetch the live supplier balance.</td></tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
