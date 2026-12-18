"use client";

import { useCallback, useEffect, useState } from "react";

type TrackerItem = { phone?: string; network?: string; capacity?: number | string; deliveryStatus?: string; status?: string };
type TrackerData = {
  message?: string;
  scanner?: { active?: boolean; waiting?: boolean; waitSeconds?: number };
  stats?: { checked?: number; delivered?: number; partial?: number; pending?: number; failed?: number };
  lastDelivered?: { trackingId?: string; summary?: string } | null;
  checkingNow?: { summary?: string } | null;
  yourOrders?: { inCurrentBatch?: TrackerItem[]; inLastDeliveredBatch?: TrackerItem[] };
};

function n(value: number | undefined) { return typeof value === "number" && Number.isFinite(value) ? value : 0; }
function tone(status: string) { const v = status.toLowerCase(); return v.includes("deliver") || v.includes("complete") ? "text-emerald-300" : v.includes("fail") ? "text-rose-300" : "text-amber-200"; }
function highlight(value: string) {
  const parts = value.split(/(#[A-Za-z0-9_-]+|\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b|\b\d{1,2}:\d{2}(?::\d{2})?\b)/g);
  return parts.map((part, index) => {
    if (/^#/.test(part)) return <span key={index} className="tracker-tag tracker-tag-ref">{part}</span>;
    if (/^\d{1,2}:\d{2}/.test(part)) return <span key={index} className="tracker-tag tracker-tag-time">{part}</span>;
    if (/^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/.test(part)) return <span key={index} className="tracker-tag tracker-tag-date">{part}</span>;
    return <span key={index}>{part}</span>;
  });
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
      setData(body.data ?? null); setError(null); setUpdatedAt(new Date());
    } catch (err) { setError(err instanceof Error ? err.message : "Delivery tracker is unavailable."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { refresh(); const timer = window.setInterval(refresh, 15_000); return () => window.clearInterval(timer); }, [refresh]);

  const scanner = data?.scanner;
  const orders = [...(data?.yourOrders?.inCurrentBatch ?? []), ...(data?.yourOrders?.inLastDeliveredBatch ?? [])].slice(0, compact ? 3 : 6);
  const metrics = [["checked", n(data?.stats?.checked), "text-slate-100"], ["delivered", n(data?.stats?.delivered), "text-emerald-300"], ["partial", n(data?.stats?.partial), "text-sky-300"], ["pending", n(data?.stats?.pending), "text-amber-200"], ["failed", n(data?.stats?.failed), "text-rose-300"]];

  return (
    <section className={`tracker-shell ${compact ? "p-4 sm:p-5" : "p-5 sm:p-6"}`} aria-live="polite">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="tracker-glyph" aria-hidden="true"><span className="h-2 w-2 rounded-full bg-emerald-300 shadow-[0_0_10px_#6ee7b7]" /></span>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-brand-goldLight">Live delivery tracker</p>
            <h2 className="mt-1 text-lg font-extrabold text-white sm:text-xl">Delivery progress</h2>
            <p className="mt-1 text-xs text-slate-400">{data?.message ?? "Scanner telemetry and fulfilment activity"}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-300">
          <span className={`h-2 w-2 rounded-full ${scanner?.active ? "bg-emerald-300" : scanner?.waiting ? "bg-amber-300" : "bg-slate-500"}`} />
          {scanner?.active ? "Scanning" : scanner?.waiting ? "Queued" : "Idle"}
        </div>
      </div>

      {error ? <div className="mt-4 rounded-xl border border-amber-300/20 bg-amber-400/10 px-3 py-2 text-xs text-amber-100">{error} <button onClick={refresh} className="ml-2 font-bold underline">Retry</button></div> : null}

      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {metrics.map(([label, value, color]) => <div key={label} className="tracker-metric"><p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">{label}</p><p className={`mt-1 text-lg font-extrabold ${color}`}>{value}</p></div>)}
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-[1.25fr_1fr]">
        <div className="tracker-readout"><div className="flex items-center justify-between"><p className="tracker-label">LATEST EVENT</p><span className="text-[10px] text-emerald-300">● LIVE</span></div><p className="mt-2 truncate text-xs font-semibold text-slate-200">{highlight(data?.lastDelivered?.summary ?? "Awaiting completed delivery signal")}</p><p className="mt-1 truncate font-mono text-[10px] text-slate-500">{highlight(data?.checkingNow?.summary ?? "queue://delivery/monitor")}</p></div>
        <div className="tracker-readout"><p className="tracker-label">NEXT POLL</p><p className="mt-2 text-xs font-semibold text-slate-200">{scanner?.waiting ? `~${n(scanner.waitSeconds)} seconds` : scanner?.active ? "Running now" : "Standby"}</p><p className="mt-1 text-[10px] text-slate-500">{loading ? "initializing telemetry" : updatedAt ? `updated ${updatedAt.toLocaleTimeString("en-GB")}` : "waiting for signal"}</p></div>
      </div>

      {!compact && orders.length ? <div className="mt-3 space-y-1.5">{orders.map((item, index) => { const status = String(item.deliveryStatus ?? item.status ?? "Pending"); return <div key={`${item.phone ?? "order"}-${index}`} className="flex items-center justify-between gap-3 rounded-xl border border-white/5 bg-white/[0.03] px-3 py-2 text-[11px]"><span className="font-mono text-slate-400">{item.phone ?? "—"}</span><span className="text-slate-500">{item.network ?? "—"} · {item.capacity != null ? `${item.capacity}GB` : "—"}</span><span className={`font-bold ${tone(status)}`}>{status}</span></div>; })}</div> : null}
    </section>
  );
}
