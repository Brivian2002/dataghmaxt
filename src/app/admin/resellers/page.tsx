"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { formatGHC } from "@/lib/money";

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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-brand-navy">Resellers &amp; approvals</h1>
        <p className="mt-1 text-sm text-brand-muted">Approve new agent registrations, suspend stores, adjust commission. Approving unlocks the public storefront and the agent dashboard.</p>
      </div>
      {note ? <div className="rounded-xl border border-brand-danger/40 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{note}</div> : null}
      <div className="card overflow-hidden p-0">
        <table className="w-full text-sm">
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
            {rows.map((r) => (
              <tr key={r.id} className="border-b border-brand-line/70">
                <td className="px-4 py-3">
                  <Link href={`/admin/resellers/${r.id}`} className="font-bold text-brand-navy hover:underline">{r.storeName ?? `@${r.username}`}</Link>
                  <p className="text-xs text-brand-muted">/{r.username}</p>
                </td>
                <td className="px-4 py-3 text-brand-muted">{r.email}</td>
                <td className="px-4 py-3 font-mono text-xs">{r.code}</td>
                <td className="px-4 py-3"><span className={`chip ${STATUS_STYLES[r.status] ?? "bg-brand-mist text-brand-muted"}`}>{r.status}</span></td>
                <td className="px-4 py-3">{(r.commissionBp / 100).toFixed(1)}%</td>
                <td className="px-4 py-3">{r.orders}</td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-2">
                    {r.status !== "active" ? (
                      <button onClick={() => act(r.id, "approve")} disabled={busy} className="btn-gold btn-sm">Approve</button>
                    ) : (
                      <button onClick={() => act(r.id, "suspend")} disabled={busy} className="btn-outline btn-sm">Suspend</button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && !busy ? (
              <tr><td colSpan={7} className="px-4 py-8 text-center text-sm text-brand-muted">No reseller accounts yet.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-brand-muted">Verified Paystack sales release reseller earnings immediately; fulfillment status remains tracked separately. Per-bundle storefront prices are managed by each agent under Dashboard &gt; My Prices.</p>
    </div>
  );
}
