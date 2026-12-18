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
  queued: "bg-violet-100 text-violet-700",
  processing: "bg-indigo-100 text-indigo-700",
  review: "bg-orange-100 text-orange-800",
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

  async function act(
    id: string,
    action: "mark_paid" | "reject" | "refresh",
    extra: Record<string, string | boolean> = {},
  ) {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/admin/withdrawals", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action, ...extra }),
      });
      const data = await res.json();
      setNote(data.detail ?? data.error ?? (res.ok ? "Done" : "Action failed"));
      if (res.ok || res.status >= 400) {
        await load();
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  function confirmReviewPaid(request: Request) {
    const payoutReference = request.payoutReference
      ?? window.prompt("Enter the DataMart payout reference confirmed with the provider:");
    if (!payoutReference?.trim()) return;
    if (!window.confirm(`Confirm that DataMart paid ${formatGHC(request.amountMinor)} to ${request.recipientPhone}?`)) return;
    void act(request.id, "mark_paid", {
      confirmProviderPaid: true,
      payoutReference: payoutReference.trim(),
      note: "Admin confirmed payout with DataMart",
    });
  }

  function markManuallyPaid(request: Request) {
    const payoutReference = window.prompt("Optional MoMo transfer reference or receipt number:", "");
    if (payoutReference === null) return;
    if (!window.confirm(`Have you already sent ${formatGHC(request.amountMinor)} to ${request.recipientPhone} on ${request.momoNetwork}? This records the request as paid and updates the reseller's withdrawn balance.`)) return;
    void act(request.id, "mark_paid", {
      note: "Manual MoMo transfer sent and confirmed by admin",
      ...(payoutReference.trim() ? { payoutReference: payoutReference.trim() } : {}),
    });
  }

  function confirmReviewUnsent(request: Request) {
    if (!window.confirm(`Confirm with DataMart that no payout was made to ${request.recipientPhone}, and release the held ${formatGHC(request.amountMinor)} back to the reseller?`)) return;
    void act(request.id, "reject", {
      confirmNoTransfer: true,
      note: "DataMart confirmed no transfer; held balance released",
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
        <div className="flex flex-wrap gap-2 text-xs">
          { ["pending", "approved", "queued", "processing", "review", "paid", "rejected"].map((status) => (
            <span key={status} className="chip bg-white/5 text-slate-300">
              {status}: {rows.filter((row) => row.status === status).length}
            </span>
          ))}
        </div>
        <label className="text-xs text-slate-400">
          Show <select className="input-dark ml-2 !w-auto !py-2" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
            <option value="all">All requests</option>
            <option value="pending">Awaiting manual payout</option>
            <option value="approved">Legacy approved</option>
            <option value="queued">Legacy queued</option>
            <option value="processing">Processing</option>
            <option value="review">Needs review</option>
            <option value="paid">Paid</option>
            <option value="rejected">Rejected</option>
          </select>
        </label>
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
              <th className="px-4 py-3">Reference / note</th>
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
                <td className="px-4 py-3"><span className={`chip ${STATUS_STYLES[r.status] ?? "bg-brand-mist text-brand-muted"}`}>{r.status === "pending" ? "Awaiting manual payout" : r.status === "approved" ? "Legacy approved" : r.status === "queued" ? "Legacy queued" : r.status}</span></td>
                <td className="max-w-56 px-4 py-3 font-mono text-[11px] break-all">{r.payoutReference ?? r.adminNote ?? "—"}</td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap justify-end gap-2">
                    {["pending", "approved", "queued"].includes(r.status) ? (
                      <>
                        <button onClick={() => markManuallyPaid(r)} disabled={busy} className="btn-gold btn-sm">Mark paid (after sending)</button>
                        <button onClick={() => void act(r.id, "reject")} disabled={busy} className="btn-outline btn-sm">Reject & release</button>
                      </>
                    ) : null}
                    {["processing", "review"].includes(r.status) ? (
                      <>
                        {r.payoutReference ? <button onClick={() => void act(r.id, "refresh")} disabled={busy} className="btn-outline btn-sm">Refresh provider status</button> : null}
                        {r.status === "review" ? (
                          <>
                            <button onClick={() => confirmReviewPaid(r)} disabled={busy} className="btn-gold btn-sm">Confirm provider-paid</button>
                            <button onClick={() => confirmReviewUnsent(r)} disabled={busy} className="btn-outline btn-sm">Release after provider check</button>
                          </>
                        ) : null}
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
        Reseller requests are accepted from 00:00–04:00 Africa/Accra and reserve the amount immediately. Send the MoMo payout yourself, then use “Mark paid (after sending)” to move it from the queue to withdrawn. Rejecting a request releases the reservation. Legacy provider-processing or review records remain held until their transfer outcome is confirmed; reseller Auto-pay is disabled.
      </p>
    </div>
  );
}
