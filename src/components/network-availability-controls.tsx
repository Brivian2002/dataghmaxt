"use client";

import { useEffect, useState } from "react";
import type { NetworkAvailabilityControl, NetworkAvailabilityKey } from "@/lib/network-availability";

const LABELS: Record<NetworkAvailabilityKey, string> = {
  MTN: "MTN",
  TELECEL: "Telecel",
  AIRTELTIGO: "AirtelTigo",
  MASHUP: "MTN MashUp",
};

export function NetworkAvailabilityControls({ endpoint }: { endpoint: string }) {
  const [rows, setRows] = useState<NetworkAvailabilityControl[]>([]);
  const [busyNetwork, setBusyNetwork] = useState<NetworkAvailabilityKey | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(endpoint, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not load network availability.");
      setRows(Array.isArray(data.networks) ? data.networks : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load network availability.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, [endpoint]);

  async function save(network: NetworkAvailabilityKey, forceOutOfStock: boolean) {
    setBusyNetwork(network);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(endpoint, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ network, forceOutOfStock }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not save network availability.");
      setNotice(forceOutOfStock
        ? `${LABELS[network]} is marked out of stock across the main and all reseller storefronts.`
        : `${LABELS[network]} now follows provider availability across all storefronts.`);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save network availability.");
    } finally {
      setBusyNetwork(null);
    }
  }

  return <section className="admin-card p-5" aria-labelledby="network-availability-title">
    <div>
      <p className="section-eyebrow">Global store control</p>
      <h2 id="network-availability-title" className="mt-1 text-xl font-extrabold text-white">Network availability</h2>
      <p className="mt-1 max-w-3xl text-sm text-slate-300">
        ON marks a network out of stock and blocks checkout/payment on the main storefront and every reseller store. OFF clears the manual override so provider inventory applies everywhere.
      </p>
    </div>

    {notice ? <p role="status" className="mt-4 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-2.5 text-sm font-semibold text-emerald-200">{notice}</p> : null}
    {error ? <p role="alert" className="mt-4 rounded-xl border border-red-400/40 bg-red-950/40 px-4 py-2.5 text-sm font-semibold text-red-200">{error}</p> : null}
    {loading && rows.length === 0 ? <p className="mt-4 text-sm text-slate-300">Loading network status…</p> : null}

    <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {rows.map((row) => {
        const busy = busyNetwork === row.network;
        const label = LABELS[row.network];
        const forceOutOfStock = row.override === true;
        return <article key={row.network} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-extrabold text-white">{label}</h3>
              <p className="mt-1 text-xs text-slate-300">Provider: {row.providerAvailable ? "available" : "out of stock"}</p>
              <p className="text-xs text-slate-300">Effective: {row.enabled ? "available" : "out of stock"}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={forceOutOfStock}
              aria-label={`${label} force out of stock ${forceOutOfStock ? "on" : "off"}`}
              disabled={busy || loading}
              onClick={() => void save(row.network, !forceOutOfStock)}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-60 ${forceOutOfStock ? "bg-red-500" : "bg-slate-500"}`}
            >
              <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${forceOutOfStock ? "translate-x-6" : "translate-x-1"}`} />
            </button>
          </div>
          <p className={`mt-3 text-xs font-bold ${forceOutOfStock ? "text-red-300" : "text-slate-400"}`}>
            Force out of stock: {forceOutOfStock ? "ON" : "OFF · provider status"}
          </p>
        </article>;
      })}
    </div>
  </section>;
}
