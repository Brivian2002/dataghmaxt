"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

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
function parseEvent(summary?: string) {
  const value = summary ?? "";
  const reference = value.match(/(?:tracking|batch)\s*#?([A-Za-z0-9_-]+)/i)?.[1] ?? "—";
  const placed = value.match(/placed at\s+(.+?)(?:,\s*delivered at|$)/i)?.[1]?.trim() ?? "—";
  const delivered = value.match(/delivered at\s+(.+)$/i)?.[1]?.trim() ?? "—";
  return { reference: reference === "—" ? "—" : `#${reference}`, placed, delivered };
}
function scannerWaitLabel(value: number | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  const total = Math.ceil(value);
  if (total === 0) return "due now";
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes > 0 ? `${minutes}m ${String(seconds).padStart(2, "0")}s` : `${seconds}s`;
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
  useEffect(() => { void refresh(); const timer = window.setInterval(refresh, 15_000); return () => window.clearInterval(timer); }, [refresh]);

  const scanner = data?.scanner;
  const orders = [...(data?.yourOrders?.inCurrentBatch ?? []), ...(data?.yourOrders?.inLastDeliveredBatch ?? [])].slice(0, compact ? 3 : 6);
  const metrics = [["checked", n(data?.stats?.checked), "text-slate-100"], ["delivered", n(data?.stats?.delivered), "text-emerald-300"], ["partial", n(data?.stats?.partial), "text-sky-300"], ["pending", n(data?.stats?.pending), "text-amber-200"], ["failed", n(data?.stats?.failed), "text-rose-300"]] as const;
  const event = useMemo(() => parseEvent(data?.lastDelivered?.summary), [data?.lastDelivered?.summary]);
  const checking = useMemo(() => parseEvent(data?.checkingNow?.summary), [data?.checkingNow?.summary]);
  const scannerLabel = loading && !data ? "CONNECTING" : scanner?.active ? "SCANNING" : scanner?.waiting ? "QUEUED" : "IDLE";
  const scannerTone = scanner?.active ? "tracker-badge-success" : scanner?.waiting ? "tracker-badge-warn" : "tracker-badge-muted";
  const scanWait = scannerWaitLabel(scanner?.waitSeconds);
  const eventExists = Boolean(data?.lastDelivered?.summary);

  return (
    <section className={`tracker-shell ${compact ? "p-3 sm:p-4" : "p-4 sm:p-5"}`} aria-live="polite">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="tracker-glyph" aria-hidden="true"><span className={`h-1.5 w-1.5 rounded-full bg-emerald-300 shadow-[0_0_9px_#6ee7b7] ${loading ? "animate-pulse" : ""}`} /></span>
          <div className="min-w-0"><p className="tracker-label text-brand-goldLight">DELIVERY TELEMETRY</p><h2 className="mt-0.5 truncate text-sm font-extrabold text-white sm:text-base">Fulfilment monitor</h2></div>
        </div>
        <span className={`tracker-badge ${scannerTone}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{scannerLabel}</span>
      </div>

      {error ? <div className="mt-3 rounded-lg border border-amber-300/20 bg-amber-400/10 px-2.5 py-2 text-[11px] text-amber-100">{error} <button onClick={refresh} className="ml-2 font-bold underline">Retry</button></div> : null}

      <div className="mt-3 grid grid-cols-3 gap-1.5 sm:grid-cols-5">
        {metrics.map(([label, value, color]) => <div key={label} className="tracker-metric"><p className="truncate text-[8px] font-bold uppercase tracking-wider text-slate-500">{label}</p><p className={`mt-0.5 text-base font-extrabold ${color}`}>{value}</p></div>)}
      </div>

      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <div className="tracker-readout min-w-0">
          <div className="flex items-center justify-between gap-2"><p className="tracker-label">LATEST EVENT</p><span className={`tracker-badge ${eventExists ? "tracker-badge-success" : "tracker-badge-muted"}`}>{eventExists ? "RECORDED" : "NO EVENT"}</span></div>
          <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            <div className="tracker-field col-span-2 min-w-0 sm:col-span-1"><span>REFERENCE</span><strong className="break-all text-emerald-200">{event.reference}</strong></div>
            <div className="tracker-field min-w-0"><span>PLACED</span><strong className="break-words text-amber-100">{event.placed}</strong></div>
            <div className="tracker-field min-w-0"><span>DELIVERED</span><strong className="break-words text-sky-200">{event.delivered}</strong></div>
          </div>
        </div>

        <div className="tracker-readout min-w-0">
          <p className="tracker-label">CURRENT SCANNER ACTION</p>
          <div className="mt-2 flex min-w-0 items-center justify-between gap-2">
            <strong className="truncate text-xs text-slate-100">{checking.reference === "—" ? "Delivery queue" : checking.reference}</strong>
            <span className={`tracker-badge shrink-0 ${scannerTone}`}>{scanner?.waiting ? "QUEUED" : scanner?.active ? "RUNNING" : "STANDBY"}</span>
          </div>
          <p className="mt-1 text-[10px] text-slate-400">
            {scanner?.waiting && scanWait ? scanWait === "due now" ? "Next scanner check is due now." : `Next scanner check in approximately ${scanWait}.` : scanner?.active ? "Scanner is processing the current batch." : "Waiting for the next scanner cycle."}
          </p>
          <p className="mt-1 truncate text-[10px] text-slate-500">{loading ? "Refreshing telemetry…" : updatedAt ? `Updated ${updatedAt.toLocaleTimeString("en-GB")}` : "Waiting for signal"}</p>
        </div>
      </div>
      <p className="mt-2 text-[9px] text-slate-500">Scanner wait is the next scan-cycle timing, not an order delivery ETA.</p>

      {!compact && orders.length ? <div className="mt-2 space-y-1">{orders.map((item, index) => { const status = String(item.deliveryStatus ?? item.status ?? "Pending"); return <div key={`${item.phone ?? "order"}-${index}`} className="flex min-w-0 items-center justify-between gap-2 rounded-lg border border-white/5 bg-white/[0.03] px-2.5 py-1.5 text-[10px]"><span className="min-w-0 truncate font-mono text-slate-400">{item.phone ?? "—"}</span><span className="shrink-0 text-slate-500">{item.network ?? "—"} · {item.capacity != null ? `${item.capacity}GB` : "—"}</span><span className={`shrink-0 font-bold ${tone(status)}`}>{status}</span></div>; })}</div> : null}
    </section>
  );
}
