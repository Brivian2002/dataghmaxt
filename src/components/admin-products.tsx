"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { formatGHC, parseGHS } from "@/lib/money";

export interface ProductRow {
  sku: string;
  network: string;
  capacityGb: number;
  displayName: string;
  upstreamPriceMinor: number;
  effectivePriceMinor: number;
  originalPriceMinor: number | null;
  isOnSale: boolean;
  agentPriceMinor: number | null;
  hidden: boolean;
  hasOverride: boolean;
  note: string | null;
}

const NETWORK_TABS = [
  { key: "ALL", label: "All" },
  { key: "MTN", label: "MTN" },
  { key: "TELECEL", label: "Telecel" },
  { key: "AIRTELTIGO", label: "AirtelTigo" },
  { key: "MASHUP", label: "MTN MashUp" },
];

const NET_CHIP: Record<string, string> = {
  MTN: "bg-[#FFCC00] text-black",
  TELECEL: "bg-[#E60000] text-white",
  AIRTELTIGO: "bg-[#0066B3] text-white",
};

/** Storefront product controls: edit price, hide/show, reset to upstream. */
export function ProductsManager({ products }: { products: ProductRow[] }) {
  const router = useRouter();
  const [tab, setTab] = useState("ALL");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [editingSku, setEditingSku] = useState<string | null>(null);
  const [priceInput, setPriceInput] = useState("");
  const [editingAgentSku, setEditingAgentSku] = useState<string | null>(null);
  const [agentPriceInput, setAgentPriceInput] = useState("");

  const visible = useMemo(() => {
    return products.filter((p) => {
      if (tab !== "ALL" && p.network !== tab) return false;
      if (query.trim() && !`${p.sku} ${p.displayName} ${p.capacityGb}gb`.toLowerCase().includes(query.trim().toLowerCase())) return false;
      return true;
    });
  }, [products, tab, query]);

  async function savePrice(sku: string) {
    const parsed = parseGHS(priceInput);
    if (parsed === null || parsed <= 0) {
      setNote("Enter a valid cedi amount, e.g. 41 or 41.50");
      return;
    }
    setBusy(true);
    setNote(null);
    try {
      const existing = products.find((p) => p.sku === sku);
      const res = await fetch("/api/admin/product-override", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sku, priceOverrideMinor: parsed, hidden: existing?.hidden ?? false }),
      });
      const body = await res.json();
      setNote(res.ok ? `${sku} price set to ${formatGHC(parsed)}` : body.error ?? "Failed");
      setEditingSku(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function saveAgentPrice(sku: string) {
    const parsed = parseGHS(agentPriceInput);
    const row = products.find((p) => p.sku === sku);
    if (parsed === null || parsed <= 0 || !row || parsed > row.effectivePriceMinor) {
      setNote("Enter an agent price at or below the current customer price.");
      return;
    }
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/admin/product-override", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sku, agentPriceMinor: parsed, hidden: row.hidden, priceOverrideMinor: row.effectivePriceMinor !== row.upstreamPriceMinor ? row.effectivePriceMinor : null }),
      });
      const body = await res.json();
      setNote(res.ok ? `${sku} reseller rate set to ${formatGHC(parsed)}` : body.error ?? "Failed");
      setEditingAgentSku(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function toggleHidden(row: ProductRow) {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/admin/product-override", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sku: row.sku, hidden: !row.hidden, priceOverrideMinor: row.effectivePriceMinor !== row.upstreamPriceMinor ? row.effectivePriceMinor : null }),
      });
      const body = await res.json();
      setNote(res.ok ? `${row.sku} ${row.hidden ? "is visible again" : "is now hidden from the storefront"}` : body.error ?? "Failed");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function resetRow(sku: string) {
    if (!window.confirm(`Reset ${sku} to its upstream price and visibility?`)) return;
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(`/api/admin/product-override/${encodeURIComponent(sku)}`, { method: "DELETE" });
      const body = await res.json();
      setNote(res.ok ? `${sku} reset to upstream settings` : body.error ?? "Failed");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-2">
          {NETWORK_TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`rounded-full px-4 py-2 text-sm font-bold transition-all ${
                tab === t.key ? "bg-brand-gold text-brand-navy shadow-pop" : "bg-white/5 text-slate-300 hover:bg-white/10"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="relative ml-auto w-full sm:w-64">
          <svg className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input className="input-dark !pl-9" placeholder="Search bundles..." value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
      </div>

      {note ? <p className="rounded-xl border border-brand-gold/30 bg-brand-gold/10 px-4 py-2.5 text-sm font-semibold text-brand-goldLight">{note}</p> : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {visible.map((row) => (
          <div key={row.sku} className={`admin-card admin-card-hover p-5 ${row.hidden ? "opacity-60" : ""}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className={`flex h-10 w-10 items-center justify-center rounded-xl text-xs font-extrabold ${NET_CHIP[row.network] ?? "bg-slate-600 text-white"}`}>
                  {row.network === "MTN" ? "MTN" : row.network === "TELECEL" ? "TEL" : row.network === "AIRTELTIGO" ? "AT" : "M+"}
                </span>
                <div>
                  <p className="font-extrabold text-white">{row.network === "MASHUP" ? "MashUp" : `${row.capacityGb}GB`}</p>
                  <p className="text-xs text-slate-400">{row.displayName}</p>
                </div>
              </div>
              <button
                onClick={() => toggleHidden(row)}
                disabled={busy}
                title={row.hidden ? "Show on storefront" : "Hide from storefront"}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${row.hidden ? "bg-slate-600" : "bg-emerald-500"}`}
                aria-label={row.hidden ? "Show on storefront" : "Hide from storefront"}
              >
                <span className={`inline-flex h-4 w-4 transform rounded-full bg-white shadow transition-transform ${row.hidden ? "translate-x-1" : "translate-x-6"}`} />
              </button>
            </div>

            <div className="mt-4 flex items-end justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Storefront price</p>
                <p className="mt-0.5 text-xl font-extrabold text-brand-goldLight">
                  {formatGHC(row.effectivePriceMinor)}
                  {row.effectivePriceMinor !== row.upstreamPriceMinor ? (
                    <span className="ml-2 text-xs font-semibold text-slate-400 line-through">{formatGHC(row.upstreamPriceMinor)}</span>
                  ) : null}
                </p>
                <p className="text-[11px] text-slate-500">Upstream: {formatGHC(row.upstreamPriceMinor)}</p>
              </div>
              {row.hasOverride ? (
                <span className="chip bg-brand-info/15 text-blue-300">Override</span>
              ) : (
                <span className="chip bg-white/5 text-slate-400">Live</span>
              )}
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <div><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Current</p><p className="mt-1 text-sm font-extrabold text-brand-goldLight">{formatGHC(row.effectivePriceMinor)}</p></div>
              <div><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Original</p><p className="mt-1 text-sm font-bold text-slate-200">{row.originalPriceMinor ? formatGHC(row.originalPriceMinor) : "—"}</p></div>
              <div><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Agent rate</p><p className="mt-1 text-sm font-extrabold text-emerald-300">{row.agentPriceMinor ? formatGHC(row.agentPriceMinor) : "Not set"}</p></div>
            </div>

            {editingAgentSku === row.sku ? (
              <div className="mt-4 rounded-xl border border-emerald-400/20 bg-emerald-500/5 p-3">
                <p className="label-dark">Agent price in cedis</p>
                <div className="flex gap-2">
                  <input className="input-dark" placeholder="e.g. 39.50" inputMode="decimal" value={agentPriceInput} onChange={(e) => setAgentPriceInput(e.target.value)} autoFocus />
                  <button onClick={() => saveAgentPrice(row.sku)} disabled={busy} className="btn-gold shrink-0 !px-4">Save</button>
                  <button onClick={() => setEditingAgentSku(null)} className="btn-ghost !border-white/15 !bg-transparent !text-slate-300">Cancel</button>
                </div>
                <p className="mt-2 text-[11px] text-slate-500">This rate is assigned by you. Resellers can set their own customer price above it.</p>
              </div>
            ) : null}

            {editingSku === row.sku ? (
              <div className="mt-4 rounded-xl border border-white/10 bg-white/5 p-3">
                <p className="label-dark">New price in cedis</p>
                <div className="flex gap-2">
                  <input
                    className="input-dark"
                    placeholder="e.g. 41 or 41.50"
                    inputMode="decimal"
                    value={priceInput}
                    onChange={(e) => setPriceInput(e.target.value)}
                    autoFocus
                  />
                  <button onClick={() => savePrice(row.sku)} disabled={busy} className="btn-gold shrink-0 !px-4">Save</button>
                  <button onClick={() => setEditingSku(null)} className="btn-ghost !border-white/15 !bg-transparent !text-slate-300">Cancel</button>
                </div>
              </div>
            ) : (
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  onClick={() => {
                    setEditingSku(row.sku);
                    setPriceInput((row.effectivePriceMinor / 100).toString());
                  }}
                  disabled={busy}
                  className="btn-ghost !border-white/15 !bg-white/5 !text-white hover:!border-brand-gold/50"
                >
                  Edit price
                </button>
                <button
                  onClick={() => {
                    setEditingAgentSku(row.sku);
                    setAgentPriceInput(row.agentPriceMinor ? (row.agentPriceMinor / 100).toString() : "");
                  }}
                  disabled={busy}
                  className="btn-ghost !border-emerald-400/20 !bg-emerald-500/5 !text-emerald-200 hover:!border-emerald-300/50"
                >
                  {row.agentPriceMinor ? "Edit agent rate" : "Set agent rate"}
                </button>
                <button
                  onClick={() => toggleHidden(row)}
                  disabled={busy}
                  className={`btn-ghost !border-white/15 !bg-white/5 hover:!border-amber-400/50 ${row.hidden ? "!text-emerald-300" : "!text-amber-300"}`}
                >
                  {row.hidden ? "Show" : "Hide"}
                </button>
                {row.hasOverride ? (
                  <button onClick={() => resetRow(row.sku)} disabled={busy} className="btn-danger">Reset</button>
                ) : null}
              </div>
            )}
            {row.hidden ? <p className="mt-3 text-xs font-semibold text-amber-300">Hidden from the storefront</p> : null}
          </div>
        ))}
      </div>

      {visible.length === 0 ? (
        <div className="admin-card p-10 text-center">
          <p className="font-extrabold text-white">No bundles match your filters</p>
          <p className="mt-1 text-sm text-slate-400">Try a different network tab or clear the search.</p>
        </div>
      ) : null}
    </div>
  );
}
