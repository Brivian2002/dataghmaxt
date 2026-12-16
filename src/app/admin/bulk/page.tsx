"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatGHC } from "@/lib/money";

interface PreviewRow {
  line: number;
  phone: string;
  network: string;
  capacityGb: number;
  priceMinor: number | null;
  error: string | null;
}

const SAMPLE = `phone,network,gb
0241234567,MTN,1
0201234567,Telecel,5
0271234567,AT,2`;

export default function AdminBulkPage() {
  const router = useRouter();
  const [csv, setCsv] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [rows, setRows] = useState<PreviewRow[] | null>(null);
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [totalMinor, setTotalMinor] = useState(0);
  const [priced, setPriced] = useState(false);
  const [verifyNote, setVerifyNote] = useState<string | null>(null);
  const [dispatched, setDispatched] = useState<string | null>(null);

  async function preview() {
    setBusy(true);
    setNote(null);
    setDispatched(null);
    try {
      const res = await fetch("/api/admin/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csv, confirm: false }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNote(data.error ?? "Preview failed");
        setRows(null);
        return;
      }
      setRows(data.rows ?? []);
      setParseErrors(data.parseErrors ?? []);
      setTotalMinor(data.totalMinor ?? 0);
      setPriced(data.priced ?? false);
      setVerifyNote(data.verifyNote ?? null);
      setNote(data.detail ?? null);
    } finally {
      setBusy(false);
    }
  }

  async function dispatch() {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/admin/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csv, confirm: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNote(data.error ?? "Dispatch failed");
        return;
      }
      setDispatched(data.detail ?? "Batch dispatched");
      setRows(null);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="card p-6">
          <p className="text-sm font-extrabold text-brand-navy">Bulk CSV dispatch</p>
          <p className="mt-1 text-xs text-brand-muted">
            One row per recipient: <code className="font-mono">phone,network,gb</code>. Networks accept MTN / Telecel / AT
            (the network is also auto-detected from the number). Dispatch goes through the documented /bulk-purchase
            endpoint - up to 50 orders per call, each with its own reference.
          </p>
          <textarea
            className="input mt-4 min-h-48 font-mono text-xs"
            value={csv}
            onChange={(e) => setCsv(e.target.value)}
            placeholder={SAMPLE}
          />
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button onClick={preview} disabled={busy || !csv.trim()} className="btn-outline">Validate &amp; price</button>
            <button onClick={dispatch} disabled={busy || !rows?.length} className="btn-gold">Dispatch batch</button>
            <button onClick={() => { setCsv(SAMPLE); setRows(null); }} className="text-xs font-bold text-brand-goldHover underline underline-offset-4">Load sample</button>
          </div>
          {note ? <p className="mt-3 text-xs font-semibold text-brand-goldHover">{note}</p> : null}
          {dispatched ? <p className="mt-3 rounded-xl border border-brand-success/40 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-700">{dispatched}</p> : null}
        </div>

        <aside className="card p-6">
          <p className="text-sm font-extrabold text-brand-navy">Batch summary</p>
          {rows ? (
            <div className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between"><span className="text-brand-muted">Valid rows</span><span className="font-bold text-brand-navy">{rows.length}</span></div>
              <div className="flex justify-between"><span className="text-brand-muted">Problem lines</span><span className="font-bold text-brand-navy">{parseErrors.length}</span></div>
              <div className="flex justify-between border-t border-brand-line pt-2">
                <span className="text-brand-muted">Estimated cost</span>
                <span className="font-extrabold text-brand-goldHover">{priced ? formatGHC(totalMinor) : "prices unavailable"}</span>
              </div>
              <p className="text-xs text-brand-muted">Priced from the developer wallet&apos;s data packages; the wallet is charged per order.</p>
              {verifyNote ? <p className="rounded-lg bg-brand-mist px-3 py-2 text-xs font-semibold text-brand-navy">{verifyNote}</p> : null}
            </div>
          ) : (
            <p className="mt-3 text-xs text-brand-muted">Paste a CSV and validate to see the cost and number pre-check before dispatching.</p>
          )}
        </aside>
      </div>

      {rows ? (
        <div className="card max-h-96 overflow-auto p-0">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="sticky top-0 bg-brand-mist">
              <tr className="text-left text-xs uppercase tracking-wider text-brand-muted">
                <th className="px-4 py-2.5">Line</th>
                <th className="px-4 py-2.5">Phone</th>
                <th className="px-4 py-2.5">Network</th>
                <th className="px-4 py-2.5">GB</th>
                <th className="px-4 py-2.5">Price</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.line} className="border-b border-brand-line/60">
                  <td className="px-4 py-2 text-xs text-brand-muted">{r.line}</td>
                  <td className="px-4 py-2 font-mono text-xs">{r.phone}</td>
                  <td className="px-4 py-2">{r.network}</td>
                  <td className="px-4 py-2">{r.capacityGb}GB</td>
                  <td className="px-4 py-2">{r.priceMinor != null ? formatGHC(r.priceMinor) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {parseErrors.length ? (
        <div className="card p-5">
          <p className="text-sm font-bold text-brand-navy">Problem lines</p>
          <ul className="mt-2 space-y-1 text-xs text-red-700">
            {parseErrors.slice(0, 10).map((e) => <li key={e}>{e}</li>)}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
