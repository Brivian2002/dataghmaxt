"use client";

import { useEffect, useState } from "react";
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

/**
 * Agent profit engine UI (Part 2): storefront price = base + profit.
 * Per-SKU prices, reset to base, live profit column. Prices below base are
 * rejected server-side.
 */
export default function ResellerPricingPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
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
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => { void load(); }, []);

  function draftFor(r: Row) {
    return drafts[r.sku] ?? (r.storeMinor / 100).toFixed(2);
  }

  function draftMinorFor(r: Row) {
    const parsed = Number(draftFor(r));
    return Number.isFinite(parsed) ? Math.round(parsed * 100) : r.storeMinor;
  }

  async function save() {
    setBusy(true);
    setNote(null);
    setOkNote(null);
    try {
      const changes = rows
        .filter((r) => {
          const v = drafts[r.sku];
          return v !== undefined && Math.round(Number(v) * 100) !== r.storeMinor;
        })
        .map((r) => ({ sku: r.sku, price: drafts[r.sku] }));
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
        setOkNote(`Saved ${changes.length} price${changes.length > 1 ? "s" : ""} - live on your storefront immediately.`);
        setDrafts({});
        await load();
      } else {
        setNote(data.error ?? "Save failed");
      }
    } finally {
      setBusy(false);
    }
  }

  async function reset(sku: string) {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/reseller/pricing", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prices: [{ sku, price: null }] }),
      });
      if (res.ok) {
        setOkNote("Price reset to base.");
        await load();
      } else {
        const data = await res.json();
        setNote(data.error ?? "Reset failed");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-brand-navy">My Prices (profit engine)</h1>
        <p className="mt-1 text-sm text-brand-muted">Set the price your customers see on your storefront. Storefront price = base price + your profit. You cannot price below the platform base.</p>
      </div>
      {note ? <div className="rounded-xl border border-brand-danger/40 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{note}</div> : null}
      {okNote ? <div className="rounded-xl border border-brand-success/40 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">{okNote}</div> : null}
      <div className="card overflow-hidden p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-brand-line bg-brand-mist/60 text-left text-xs uppercase tracking-wider text-brand-muted">
              <th className="px-4 py-3">Bundle</th>
              <th className="px-4 py-3">Base price</th>
              <th className="px-4 py-3">My storefront price</th>
              <th className="px-4 py-3">Markup</th>
              <th className="px-4 py-3">My profit</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.sku} className="border-b border-brand-line/70">
                <td className="px-4 py-3 font-bold text-brand-navy">{r.displayName}</td>
                <td className="px-4 py-3 text-brand-muted">{formatGHC(r.baseMinor)}</td>
                <td className="px-4 py-3">
                  <input
                    className="input w-28"
                    inputMode="decimal"
                    value={draftFor(r)}
                    onChange={(e) => setDrafts((d) => ({ ...d, [r.sku]: e.target.value }))}
                  />
                </td>
                <td className="px-4 py-3 font-bold text-brand-goldHover">
                  {r.baseMinor > 0 ? `${(((draftMinorFor(r) - r.baseMinor) / r.baseMinor) * 100).toFixed(1)}%` : "—"}
                </td>
                <td className={`px-4 py-3 font-bold ${draftMinorFor(r) - r.baseMinor > 0 ? "text-emerald-700" : "text-brand-muted"}`}>
                  {draftMinorFor(r) - r.baseMinor > 0 ? `+ ${formatGHC(draftMinorFor(r) - r.baseMinor)}` : "—"}
                  {r.isCustom ? <span className="chip ml-2 bg-brand-gold/15 text-brand-goldHover">custom</span> : null}
                </td>
                <td className="px-4 py-3 text-right">
                  {r.isCustom ? <button onClick={() => reset(r.sku)} disabled={busy} className="btn-outline btn-sm">Reset</button> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button onClick={save} disabled={busy} className="btn-gold">Save changes</button>
    </div>
  );
}
