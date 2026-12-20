"use client";

import { useEffect, useMemo, useState } from "react";
import { formatGHC } from "@/lib/money";

interface Row {
  sku: string;
  network: string;
  capacityGb: number;
  displayName: string;
  baseMinor: number;
  storeMinor: number;
  profitMinor: number;
  isCustom: boolean;
}

const NETWORK_LABELS: Record<string, string> = {
  MTN: "MTN",
  TELECEL: "Telecel",
  AIRTELTIGO: "AirtelTigo",
  MASHUP: "MTN MashUp",
};

const NETWORK_TAB_STYLES: Record<string, { active: string; inactive: string; countActive: string; countInactive: string }> = {
  ALL: { active: "border-brand-navy bg-brand-navy text-white shadow-card", inactive: "border-brand-navy/25 bg-brand-navy/[0.04] text-brand-navy hover:border-brand-navy/50 hover:bg-brand-navy/[0.08]", countActive: "bg-white/15 text-white", countInactive: "bg-brand-navy/10 text-brand-navy" },
  MTN: { active: "border-[#FFCC00] bg-[#FFCC00] text-[#171717] shadow-card", inactive: "border-[#FFCC00] bg-[#FFCC00]/25 text-[#171717] hover:bg-[#FFCC00]/40", countActive: "bg-black/10 text-[#171717]", countInactive: "bg-[#FFCC00]/40 text-[#171717]" },
  TELECEL: { active: "border-[#E60000] bg-[#E60000] text-white shadow-card", inactive: "border-[#E60000] bg-[#E60000]/20 text-[#970000] hover:bg-[#E60000]/35", countActive: "bg-white/20 text-white", countInactive: "bg-[#E60000]/15 text-[#970000]" },
  AIRTELTIGO: { active: "border-[#0066B3] bg-[#0066B3] text-white shadow-card", inactive: "border-[#0066B3] bg-[#0066B3]/20 text-[#00528F] hover:bg-[#0066B3]/35", countActive: "bg-white/20 text-white", countInactive: "bg-[#0066B3]/15 text-[#00528F]" },
  MASHUP: { active: "border-brand-gold bg-brand-gold text-brand-navy shadow-card", inactive: "border-brand-gold bg-brand-gold/30 text-brand-navy hover:bg-brand-gold/45", countActive: "bg-brand-navy/10 text-brand-navy", countInactive: "bg-brand-gold/35 text-brand-navy" },
};

/** Per-network reseller prices; the server remains authoritative for price floors. */
export default function ResellerPricingPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [selectedNetwork, setSelectedNetwork] = useState("ALL");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [okNote, setOkNote] = useState<string | null>(null);

  async function load() {
    setBusy(true);
    try {
      const res = await fetch("/api/reseller/pricing", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) setRows(data.rows ?? []);
      else setNote(data.error ?? "Could not load pricing");
    } catch {
      setNote("Could not load pricing. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => { void load(); }, []);

  const networks = useMemo(() => [...new Set(rows.map((row) => row.network))], [rows]);
  const visibleRows = selectedNetwork === "ALL" ? rows : rows.filter((row) => row.network === selectedNetwork);
  const dirtyCount = rows.filter((row) => {
    const draft = drafts[row.sku];
    return draft !== undefined && Math.round(Number(draft) * 100) !== row.storeMinor;
  }).length;

  function draftFor(row: Row) {
    return drafts[row.sku] ?? (row.storeMinor / 100).toFixed(2);
  }

  function draftMinorFor(row: Row) {
    const parsed = Number(draftFor(row));
    return Number.isFinite(parsed) ? Math.round(parsed * 100) : row.storeMinor;
  }

  async function save() {
    setBusy(true);
    setNote(null);
    setOkNote(null);
    try {
      const changes = rows
        .filter((row) => {
          const value = drafts[row.sku];
          return value !== undefined && Math.round(Number(value) * 100) !== row.storeMinor;
        })
        .map((row) => ({ sku: row.sku, price: drafts[row.sku] }));
      if (changes.length === 0) {
        setOkNote("No changes to save.");
        return;
      }
      const res = await fetch("/api/reseller/pricing", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prices: changes }),
      });
      const data = await res.json();
      if (res.ok) {
        setOkNote(`Saved ${changes.length} price${changes.length > 1 ? "s" : ""}. Your storefront now reflects the updated prices.`);
        setDrafts({});
        await load();
      } else {
        setNote(data.error ?? "Save failed");
      }
    } catch {
      setNote("Prices could not be saved. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function reset(sku: string) {
    setBusy(true);
    setNote(null);
    setOkNote(null);
    try {
      const res = await fetch("/api/reseller/pricing", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prices: [{ sku, price: null }] }),
      });
      if (res.ok) {
        setDrafts((current) => { const next = { ...current }; delete next[sku]; return next; });
        setOkNote("Price reset to the admin/base price on your storefront.");
        await load();
      } else {
        const data = await res.json();
        setNote(data.error ?? "Reset failed");
      }
    } catch {
      setNote("Price could not be reset. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  function priceEditor(row: Row) {
    const minimum = (row.baseMinor / 100).toFixed(2);
    return <label className="block text-left">
      <span className="mb-2 block text-xs font-extrabold uppercase tracking-wide text-slate-200">Set your customer price</span>
      <span className="flex min-w-0 items-stretch overflow-hidden rounded-xl border-2 border-brand-gold/60 bg-[#132238] shadow-sm focus-within:border-brand-gold focus-within:ring-2 focus-within:ring-brand-gold/25">
        <span className="flex shrink-0 items-center border-r border-white/10 bg-brand-gold/15 px-3 text-sm font-extrabold text-brand-goldLight">GH₵</span>
        <input
          className="min-w-0 w-full border-0 bg-transparent px-3 py-2.5 text-base font-extrabold tabular-nums text-white outline-none focus:ring-0"
          type="number"
          min={minimum}
          step="0.01"
          inputMode="decimal"
          value={draftFor(row)}
          onChange={(event) => setDrafts((current) => ({ ...current, [row.sku]: event.target.value }))}
          aria-label={`Selling price for ${row.displayName}`}
        />
      </span>
      <span className="mt-1.5 block text-[11px] font-semibold text-slate-400">Minimum allowed: <strong className="text-slate-200">{formatGHC(row.baseMinor)}</strong> · your profit is the amount above this.</span>
    </label>;
  }

  function priceDetails(row: Row) {
    const profit = draftMinorFor(row) - row.baseMinor;
    return <div className="grid grid-cols-2 gap-3 text-sm">
      <div><p className="text-xs text-brand-muted">Admin/base price</p><p className="mt-0.5 font-semibold text-brand-navy">{formatGHC(row.baseMinor)}</p></div>
      <div><p className="text-xs text-brand-muted">Expected profit</p><p className={`mt-0.5 font-bold ${profit > 0 ? "text-emerald-700" : "text-brand-muted"}`}>{profit > 0 ? `+ ${formatGHC(profit)}` : "—"}</p></div>
      <div><p className="text-xs text-brand-muted">Profit margin over base</p><p className="mt-0.5 font-semibold text-brand-navy">{row.baseMinor > 0 ? `${((profit / row.baseMinor) * 100).toFixed(1)}%` : "—"}</p></div>
      <div><p className="text-xs text-brand-muted">Storefront selling price</p><p className="mt-0.5 font-semibold text-brand-navy">{formatGHC(draftMinorFor(row))}</p></div>
    </div>;
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="section-eyebrow">Storefront pricing</p>
          <h1 className="mt-1 text-2xl font-extrabold text-brand-navy">Manage network prices</h1>
          <p className="mt-1 max-w-2xl text-sm text-brand-muted">Choose a network to manage its products. Your customer price cannot be lower than the admin/base price; your expected profit is shown for every product.</p>
        </div>
        <button onClick={save} disabled={busy || dirtyCount === 0} className="btn-gold w-full shrink-0 sm:w-auto">
          {busy ? "Saving…" : dirtyCount ? `Save ${dirtyCount} change${dirtyCount === 1 ? "" : "s"}` : "Save changes"}
        </button>
      </header>

      {note ? <div role="alert" className="rounded-xl border border-brand-danger/40 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{note}</div> : null}
      {okNote ? <div role="status" className="rounded-xl border border-brand-success/40 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">{okNote}</div> : null}

      <nav className="flex gap-2 overflow-x-auto pb-1" aria-label="Select product network" role="tablist">
        {[{ key: "ALL", label: "All networks" }, ...networks.map((key) => ({ key, label: NETWORK_LABELS[key] ?? key }))].map((network) => {
          const count = network.key === "ALL" ? rows.length : rows.filter((row) => row.network === network.key).length;
          const active = selectedNetwork === network.key;
          const styles = NETWORK_TAB_STYLES[network.key] ?? NETWORK_TAB_STYLES.ALL;
          return <button key={network.key} id={`pricing-tab-${network.key}`} type="button" role="tab" aria-selected={active} aria-controls="pricing-products" onClick={() => setSelectedNetwork(network.key)} className={`inline-flex shrink-0 items-center gap-2 rounded-full border px-4 py-2.5 text-sm font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold focus-visible:ring-offset-2 ${active ? styles.active : styles.inactive}`}>
            {network.label}<span className={`rounded-full px-2 py-0.5 text-xs ${active ? styles.countActive : styles.countInactive}`}>{count}</span>
          </button>;
        })}
      </nav>

      <section id="pricing-products" role="tabpanel" aria-labelledby={`pricing-tab-${selectedNetwork}`} className="min-w-0">
        {busy && rows.length === 0 ? <div className="card p-8 text-center text-sm text-brand-muted">Loading available networks and prices…</div> : null}
        {!busy && rows.length === 0 ? <div className="card p-8 text-center text-sm text-brand-muted">No active products are available to price right now.</div> : null}
        {visibleRows.length > 0 ? <>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="font-bold text-brand-navy">{selectedNetwork === "ALL" ? "All products" : NETWORK_LABELS[selectedNetwork] ?? selectedNetwork}</h2>
            <span className="text-xs text-brand-muted">{visibleRows.length} {visibleRows.length === 1 ? "product" : "products"}</span>
          </div>
          <div className="grid gap-3 lg:hidden">
            {visibleRows.map((row) => <article key={row.sku} className="card space-y-4 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0"><span className="chip bg-brand-mist text-brand-navy">{NETWORK_LABELS[row.network] ?? row.network}</span><h3 className="mt-2 font-extrabold text-brand-navy">{row.displayName}</h3></div>
                {row.isCustom ? <span className="chip shrink-0 bg-brand-gold/15 text-brand-goldHover">Custom</span> : null}
              </div>
              {priceDetails(row)}
              <div className="rounded-2xl border border-brand-gold/30 bg-brand-gold/[0.04] p-3">{priceEditor(row)}</div>
              {row.isCustom ? <button onClick={() => reset(row.sku)} disabled={busy} className="btn-outline btn-sm w-full">Reset to base price</button> : null}
            </article>)}
          </div>
          <div className="card hidden overflow-hidden p-0 lg:block">
            <div className="overflow-x-auto"><table className="w-full min-w-[900px] text-sm">
              <thead><tr className="border-b border-brand-line bg-brand-mist/60 text-left text-xs uppercase tracking-wider text-brand-muted"><th className="px-4 py-3">Product</th><th className="px-4 py-3">Admin/base price</th><th className="px-4 py-3">Selling price</th><th className="px-4 py-3">Expected profit</th><th className="px-4 py-3">Profit margin</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
              <tbody>{visibleRows.map((row) => {
                const profit = draftMinorFor(row) - row.baseMinor;
                return <tr key={row.sku} className="border-b border-brand-line/70 last:border-0">
                  <td className="px-4 py-3"><span className="chip bg-brand-mist text-brand-navy">{NETWORK_LABELS[row.network] ?? row.network}</span><p className="mt-1 font-bold text-brand-navy">{row.displayName}</p></td>
                  <td className="px-4 py-3 font-medium text-brand-muted">{formatGHC(row.baseMinor)}</td>
                  <td className="w-48 px-4 py-3">{priceEditor(row)}</td>
                  <td className={`px-4 py-3 font-bold ${profit > 0 ? "text-emerald-700" : "text-brand-muted"}`}>{profit > 0 ? `+ ${formatGHC(profit)}` : "—"}</td>
                  <td className="px-4 py-3 font-semibold text-brand-navy">{row.baseMinor > 0 ? `${((profit / row.baseMinor) * 100).toFixed(1)}%` : "—"}</td>
                  <td className="px-4 py-3 text-right">{row.isCustom ? <button onClick={() => reset(row.sku)} disabled={busy} className="btn-outline btn-sm">Reset</button> : <span className="text-xs text-brand-muted">Base price</span>}</td>
                </tr>;
              })}</tbody>
            </table></div>
          </div>
        </> : null}
      </section>
      <p className="text-xs text-brand-muted">Saved prices are used by your storefront and checkout. The platform base-price floor is enforced by the server.</p>
    </div>
  );
}
