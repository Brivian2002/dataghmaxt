"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

interface Row {
  id: string;
  email: string;
  storeName: string | null;
  username: string;
  code: string;
  status: string;
  commissionBp: number;
  orders: number;
  createdAt: string;
}

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-amber-100 text-amber-800",
  active: "bg-emerald-100 text-emerald-700",
  suspended: "bg-red-100 text-red-700",
};

function resellerName(row: Row) {
  return row.storeName ?? `@${row.username}`;
}

export default function AdminResellersPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function load() {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/resellers", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) setRows(data.resellers ?? []);
      else setNote(data.error ?? "Could not load resellers");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void load(); }, []);

  async function act(id: string, action: "approve" | "suspend") {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/admin/resellers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      const data = await res.json();
      if (res.ok) await load();
      else setNote(data.error ?? "Action failed");
    } finally {
      setBusy(false);
    }
  }

  function actionButton(row: Row, compact = false) {
    return row.status !== "active" ? (
      <button onClick={() => act(row.id, "approve")} disabled={busy} className={`btn-gold ${compact ? "flex-1" : "btn-sm"}`}>Approve</button>
    ) : (
      <button onClick={() => act(row.id, "suspend")} disabled={busy} className={`btn-outline ${compact ? "flex-1" : "btn-sm"}`}>Suspend</button>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-brand-navy">Resellers &amp; approvals</h1>
        <p className="mt-1 text-sm text-brand-muted">Approve new agent registrations, suspend stores and review commissions.</p>
      </div>
      {note ? <div className="rounded-xl border border-brand-danger/40 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{note}</div> : null}

      <div className="card hidden overflow-hidden p-0 md:block">
        <div className="max-w-full overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-brand-line bg-brand-mist/60 text-left text-xs uppercase tracking-wider text-brand-muted">
              <th className="px-4 py-3">Store</th>
              <th className="px-4 py-3">Owner</th>
              <th className="px-4 py-3">Code</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Commission</th>
              <th className="px-4 py-3">Orders</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-b border-brand-line/70">
                <td className="px-4 py-3">
                  <Link href={`/admin/resellers/${row.id}`} className="font-bold text-brand-navy hover:underline">{resellerName(row)}</Link>
                  <p className="text-xs text-brand-muted">/{row.username}</p>
                </td>
                <td className="px-4 py-3 text-brand-muted">{row.email}</td>
                <td className="px-4 py-3 font-mono text-xs">{row.code}</td>
                <td className="px-4 py-3"><span className={`chip ${STATUS_STYLES[row.status] ?? "bg-brand-mist text-brand-muted"}`}>{row.status}</span></td>
                <td className="px-4 py-3">{(row.commissionBp / 100).toFixed(1)}%</td>
                <td className="px-4 py-3">{row.orders}</td>
                <td className="px-4 py-3"><div className="flex justify-end gap-2">{actionButton(row)}</div></td>
              </tr>
            ))}
            {rows.length === 0 && !busy ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-brand-muted">No reseller accounts yet.</td></tr>
            ) : null}
          </tbody>
        </table>
        </div>
      </div>

      <div className="grid gap-3 md:hidden">
        {rows.map((row) => (
          <article key={row.id} className="card space-y-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link href={`/admin/resellers/${row.id}`} className="block truncate text-base font-extrabold text-brand-navy hover:underline">{resellerName(row)}</Link>
                <p className="mt-0.5 text-xs text-brand-muted">/{row.username} <span className="px-1">·</span> <span className="font-mono">{row.code}</span></p>
              </div>
              <span className={`chip shrink-0 ${STATUS_STYLES[row.status] ?? "bg-brand-mist text-brand-muted"}`}>{row.status}</span>
            </div>
            <p className="break-all text-xs text-brand-muted">{row.email}</p>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-xl border border-brand-line bg-brand-mist/60 px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-brand-muted">Commission</p>
                <p className="mt-1 text-lg font-extrabold text-brand-navy">{(row.commissionBp / 100).toFixed(1)}%</p>
              </div>
              <div className="rounded-xl border border-brand-line bg-brand-mist/60 px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-brand-muted">Orders</p>
                <p className="mt-1 text-lg font-extrabold text-brand-navy">{row.orders.toLocaleString("en-GB")}</p>
              </div>
            </div>
            <div className="flex gap-2">
              <Link href={`/admin/resellers/${row.id}`} className="btn-outline btn-sm flex-1 text-center">Details</Link>
              {actionButton(row, true)}
            </div>
          </article>
        ))}
        {rows.length === 0 && !busy ? <div className="card p-6 text-center text-sm text-brand-muted">No reseller accounts yet.</div> : null}
        {rows.length === 0 && busy ? <div className="card p-6 text-center text-sm text-brand-muted">Loading resellers…</div> : null}
      </div>
      <p className="text-xs text-brand-muted">Verified Paystack sales release reseller earnings immediately; fulfillment status is tracked separately. Per-bundle prices are managed under Dashboard &gt; My Prices.</p>
    </div>
  );
}
