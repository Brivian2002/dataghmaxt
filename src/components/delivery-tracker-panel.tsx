"use client";

import { useCallback, useEffect, useState } from "react";

type TrackerItem = {
  phone?: string;
  network?: string;
  capacity?: number | string;
  deliveryStatus?: string;
  status?: string;
};

type TrackerData = {
  message?: string;
  scanner?: { active?: boolean; waiting?: boolean; waitSeconds?: number };
  stats?: { checked?: number; delivered?: number; partial?: number; pending?: number; failed?: number };
  lastDelivered?: { trackingId?: string; summary?: string } | null;
  checkingNow?: { summary?: string } | null;
  yourOrders?: { inCurrentBatch?: TrackerItem[]; inLastDeliveredBatch?: TrackerItem[] };
};

function number(value: number | undefined) {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function scannerLabel(scanner?: TrackerData["scanner"]) {
  if (scanner?.active) return "Active";
  if (scanner?.waiting) return "Waiting";
  return "Idle";
}

function statusTone(status: string) {
  const value = status.toLowerCase();
  if (value.includes("deliver") || value.includes("complete")) return "text-emerald-300";
  if (value.includes("fail")) return "text-red-300";
  return "text-amber-200";
}

export function DeliveryTrackerPanel({ compact = false }: { compact?: boolean }) {
  const [data, setData] = useState<TrackerData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/delivery-tracker", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Delivery tracker is unavailable.");
      setData(body.data ?? null);
      setError(null);
      setUpdatedAt(new Date());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delivery tracker is unavailable.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 15_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const stats = data?.stats;
  const currentBatch = data?.yourOrders?.inCurrentBatch ?? [];
  const recentBatch = data?.yourOrders?.inLastDeliveredBatch ?? [];
  const orders = [...currentBatch, ...recentBatch].slice(0, compact ? 4 : 8);

  return (
    <section className={`rounded-3xl bg-[#0f1a2e] text-white shadow-dark ${compact ? "p-5" : "p-6 sm:p-8"}`} aria-live="polite">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-brand-goldLight">Live delivery tracker</p>
          <h2 className={`${compact ? "text-xl" : "text-2xl sm:text-3xl"} mt-2 font-extrabold`}>Delivery scanner status</h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">
            {data?.message ?? "Live delivery updates appear here as the scanner checks orders."}
          </p>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold">
          <span className={`h-2.5 w-2.5 rounded-full ${data?.scanner?.active ? "bg-emerald-400" : data?.scanner?.waiting ? "bg-amber-300" : "bg-slate-400"}`} />
          {scannerLabel(data?.scanner)}
        </div>
      </div>

      {error ? (
        <div className="mt-5 rounded-2xl border border-amber-300/20 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
          {error} <button onClick={refresh} className="ml-2 font-bold underline underline-offset-2">Retry</button>
        </div>
      ) : null}

      <div className={`mt-6 grid gap-3 ${compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-5"}`}>
        {[
          ["Checked", number(stats?.checked), "text-slate-100"],
          ["Delivered", number(stats?.delivered), "text-emerald-300"],
          ["Partial", number(stats?.partial), "text-sky-300"],
          ["Pending", number(stats?.pending), "text-amber-200"],
          ["Failed", number(stats?.failed), "text-red-300"],
        ].map(([label, value, tone]) => (
          <div key={label} className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
            <p className={`mt-1 text-2xl font-extrabold ${tone}`}>{value}</p>
          </div>
        ))}
      </div>

      <div className={`mt-5 grid gap-4 ${compact ? "" : "lg:grid-cols-2"}`}>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Latest activity</p>
          <p className="mt-3 text-sm font-semibold text-white">{data?.lastDelivered?.summary ?? "No completed delivery has been reported yet."}</p>
          {data?.checkingNow?.summary ? <p className="mt-2 text-xs text-slate-400">{data.checkingNow.summary}</p> : null}
        </div>
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Scanner timing</p>
          <p className="mt-3 text-sm font-semibold text-white">
            {data?.scanner?.waiting ? `Next check in about ${number(data.scanner.waitSeconds)} seconds.` : data?.scanner?.active ? "The scanner is checking deliveries now." : "The scanner is not currently running."}
          </p>
          <p className="mt-2 text-xs text-slate-400">{loading ? "Refreshing…" : updatedAt ? `Updated ${updatedAt.toLocaleTimeString("en-GB")}` : "Waiting for first update"}</p>
        </div>
      </div>

      {!compact && orders.length > 0 ? (
        <div className="mt-5 overflow-x-auto rounded-2xl border border-white/10">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="bg-white/5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <tr><th className="px-4 py-3">Recipient</th><th className="px-4 py-3">Network</th><th className="px-4 py-3">Bundle</th><th className="px-4 py-3">Status</th></tr>
            </thead>
            <tbody>
              {orders.map((item, index) => {
                const itemStatus = String(item.deliveryStatus ?? item.status ?? "Pending");
                return (
                  <tr key={`${item.phone ?? "order"}-${index}`} className="border-t border-white/10">
                    <td className="px-4 py-3 font-semibold text-slate-200">{item.phone ?? "—"}</td>
                    <td className="px-4 py-3 text-slate-300">{item.network ?? "—"}</td>
                    <td className="px-4 py-3 text-slate-300">{item.capacity != null ? `${item.capacity}GB` : "—"}</td>
                    <td className={`px-4 py-3 font-bold ${statusTone(itemStatus)}`}>{itemStatus}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
