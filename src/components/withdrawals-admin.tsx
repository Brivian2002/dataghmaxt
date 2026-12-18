"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatGHC } from "@/lib/money";

interface Request {
  id: string;
  amountMinor: number;
  momoNetwork: string;
  recipientPhone: string;
  recipientName: string | null;
  status: string;
  adminNote: string | null;
  payoutReference: string | null;
  createdAt: string;
  reseller: { storeName: string | null; username: string; code: string; user: { email: string } };
}

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-amber-100 text-amber-800",
  approved: "bg-sky-100 text-sky-700",
  paid: "bg-emerald-100 text-emerald-700",
  rejected: "bg-red-100 text-red-700",
};

export function WithdrawalsAdminClient() {
  const router = useRouter();
  const [rows, setRows] = useState<Request[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const visibleRows = rows.filter((row) => statusFilter === "all" || row.status === statusFilter);

  async function load() {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/withdrawals", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) setRows(data.requests ?? []);
      else setNote(data.error ?? "Could not load withdrawals");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void load(); }, []);

  async function act(id: string, action: "approve" | "mark_paid" | "reject" | "autopay") {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/admin/withdrawals", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      const data = await res.json();
      setNote(data.detail ?? data.error ?? (res.ok ? "Done" : "Action failed"));
      if (res.ok) {
        await load();
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
        <div className="flex flex-wrap gap-2 text-xs">{["pending", "approved", "paid", "rejected"].map((status) => <span key={status} className="chip bg-white/5 text-slate-300">{status}: {rows.filter((row) => row.status === status).length}</span>)}</div>
        <label className="text-xs text-slate-400">Show <select className="input-dark ml-2 !w-auto !py-2" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">All requests</option><option value="pending">Pending</option><option value="approved">Approved</option><option value="paid">Paid</option><option value="rejected">Rejected</option></select></label>
      </div>
      {note ? <p className="text-xs font-semibold text-brand-goldHover">{note}</p> : null}
      <div className="admin-card overflow-x-auto p-0">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-brand-line bg-brand-mist/60 text-left text-xs uppercase tracking-wider text-brand-muted">
              <th className="px-4 py-3">Agent</th>
              <th className="px-4 py-3">Amount</th>
              <th className="px-4 py-3">Payout to</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Reference</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.map((r) => (
              <tr key={r.id} className="border-b border-brand-line/70">
                <td className="px-4 py-3">
                  <p className="font-bold text-brand-navy">{r.reseller.storeName ?? `@${r.reseller.username}`}</p>
                  <p className="text-xs text-brand-muted">{r.reseller.code} · {new Date(r.createdAt).toLocaleDateString("en-GB")}</p>
                </td>
                <td className="px-4 py-3 font-extrabold text-brand-goldHover">{formatGHC(r.amountMinor)}</td>
                <td className="px-4 py-3 text-xs">
                  {r.momoNetwork} · {r.recipientPhone}
                  {r.recipientName ? <p className="text-brand-muted">{r.recipientName}</p> : null}
                </td>
                <td className="px-4 py-3"><span className={`chip ${STATUS_STYLES[r.status] ?? "bg-brand-mist text-brand-muted"}`}>{r.status}</span></td>
                <td className="px-4 py-3 font-mono text-[11px]">{r.payoutReference ?? r.adminNote ?? "—"}</td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap justify-end gap-2">
                    {r.status === "pending" ? (
                      <>
                        <button onClick={() => act(r.id, "approve")} disabled={busy} className="btn-gold btn-sm">Approve</button>
                        <button onClick={() => act(r.id, "reject")} disabled={busy} className="btn-outline btn-sm">Reject</button>
                      </>
                    ) : null}
                    {r.status === "approved" ? (
                      <>
                        <button onClick={() => act(r.id, "mark_paid")} disabled={busy} className="btn-gold btn-sm">Mark paid</button>
                        <button onClick={() => act(r.id, "autopay")} disabled={busy} className="btn-outline btn-sm" title="Dispatch an approved payout through the DataMart withdrawal API">Auto-pay</button>
                        <button onClick={() => act(r.id, "reject")} disabled={busy} className="btn-outline btn-sm">Reject</button>
                      </>
                    ) : null}
                    {["paid", "rejected"].includes(r.status) ? <span className="text-xs text-brand-muted">—</span> : null}
                  </div>
                </td>
              </tr>
            ))}
            {visibleRows.length === 0 && !busy ? (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-sm text-brand-muted">No withdrawal requests yet.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-brand-muted">
        Approve debits the agent&apos;s balance immediately. Pay the MoMo transfer yourself and then mark it paid, or use
        Auto-pay to send it through the DataMart withdrawal API from the platform wallet (requires the withdrawal signing
        secret env var; DataMart must enable withdrawal access on the key).
      </p>
    </div>
  );
}
