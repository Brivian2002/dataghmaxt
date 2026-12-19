"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatGHC } from "@/lib/money";
import { PaymentPill, Badge } from "@/components/ui";
import { maskPhone } from "@/lib/phone";

interface Row {
  id: string;
  reference: string;
  provider: string;
  providerReference: string;
  amountMinor: number;
  currency: string;
  status: string;
  verifiedAt: string | null;
  recipient: string;
  sku: string;
  events: number;
  createdAt: string;
}

/** Transactions table with per-row Verify Transaction + a store-sync action. */
export function PaymentsAdminClient() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [verifying, setVerifying] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [providerFilter, setProviderFilter] = useState("all");
  const visibleRows = rows.filter((row) => (statusFilter === "all" || row.status === statusFilter) && (providerFilter === "all" || row.provider === providerFilter));

  async function load() {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/payments", { cache: "no-store" });
      const data = await res.json();
      if (Array.isArray(data)) setRows(data);
      else if (data?.error) setNote(data.error);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void load();
    const onAutoPaymentCheck = () => void load();
    window.addEventListener("admin-payment-check-complete", onAutoPaymentCheck);
    const timer = window.setInterval(() => {
      void syncStore();
    }, 60_000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("admin-payment-check-complete", onAutoPaymentCheck);
    };
  }, []);

  async function verify(providerReference: string) {
    setVerifying(providerReference);
    setNote(null);
    try {
      const res = await fetch("/api/admin/payments/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerReference }),
      });
      const data = await res.json();
      setNote(data.detail ?? data.error ?? "Done");
      if (res.ok) {
        await load();
        router.refresh();
      }
    } finally {
      setVerifying(null);
    }
  }

  async function syncStore() {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/admin/orders/sync-store", { method: "POST" });
      const data = await res.json();
      setNote(data.detail ?? data.error ?? "Sync done");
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
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={syncStore} disabled={busy} className="btn-gold btn-sm">Sync store transactions</button>
        <label className="text-xs text-slate-400">Status <select className="input-dark ml-2 !w-auto !py-2" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">All statuses</option>{[...new Set(rows.map((row) => row.status))].map((status) => <option key={status} value={status}>{status.replace(/_/g, " ")}</option>)}</select></label>
        <label className="text-xs text-slate-400">Provider <select className="input-dark ml-2 !w-auto !py-2" value={providerFilter} onChange={(event) => setProviderFilter(event.target.value)}><option value="all">All providers</option>{[...new Set(rows.map((row) => row.provider))].map((provider) => <option key={provider} value={provider}>{provider.replace(/_/g, " ")}</option>)}</select></label>
        {note ? <p className="text-xs font-semibold text-brand-goldHover">{note}</p> : null}
      </div>
      <div className="admin-card overflow-x-auto">
        <table className="w-full min-w-[760px]">
          <thead className="border-b border-white/10 bg-white/5">
            <tr>
              <th className="th">Provider reference</th>
              <th className="th">Order</th>
              <th className="th">Recipient</th>
              <th className="th">Amount</th>
              <th className="th">Provider</th>
              <th className="th">Status</th>
              <th className="th">Verified</th>
              <th className="th text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {visibleRows.map((p) => (
              <tr key={p.id} className="hover:bg-white/5">
                <td className="td font-mono text-xs">{p.providerReference}</td>
                <td className="td font-semibold">{p.reference}</td>
                <td className="td">{p.recipient}</td>
                <td className="td font-semibold">{formatGHC(p.amountMinor)}</td>
                <td className="td"><Badge tone={p.provider === "paystack" ? "success" : "info"}>{p.provider.replace(/_/g, " ")}</Badge></td>
                <td className="td"><PaymentPill status={p.status} /></td>
                <td className="td text-xs">{p.verifiedAt ? new Date(p.verifiedAt).toLocaleString("en-GB") : "—"}</td>
                <td className="td text-right">
                  {p.status === "payment_verified" ? (
                    <span className="text-xs text-slate-400">Verified</span>
                  ) : (
                    <button onClick={() => verify(p.providerReference)} disabled={verifying === p.providerReference} className="btn-outline btn-sm">
                      {verifying === p.providerReference ? "Verifying…" : "Verify"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {visibleRows.length === 0 && !busy ? (
              <tr><td className="td text-slate-400" colSpan={8}>No payment intents recorded yet.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-400">
        Paystack payments are checked automatically every 30 seconds while an admin page is open, using the provider&apos;s
        exact reference, amount and currency. Legacy DataMart store handoffs still require an explicit successful payment
        status and exact amount match; delivery status alone is not payment proof. Reseller earnings are credited only
        after verified payment and completed fulfilment.
      </p>
    </div>
  );
}
