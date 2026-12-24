"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatGHC } from "@/lib/money";
import { PaymentPill, Badge } from "@/components/ui";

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

/** In-place Payments workspace with responsive review and existing verification controls. */
export function PaymentsAdminClient() {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [verifying, setVerifying] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [providerFilter, setProviderFilter] = useState("all");
  const visibleRows = rows.filter((row) => (statusFilter === "all" || row.status === statusFilter) && (providerFilter === "all" || row.provider === providerFilter));
  const verifiedRows = rows.filter((row) => row.status === "payment_verified");
  const verifiedValueMinor = verifiedRows.reduce((total, row) => total + row.amountMinor, 0);
  const notVerifiedCount = rows.length - verifiedRows.length;
  const statuses = [...new Set(rows.map((row) => row.status))];
  const providers = [...new Set(rows.map((row) => row.provider))];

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

  async function syncStore(includePaystack = false) {
    setBusy(true);
    setNote(null);
    try {
      const endpoint = includePaystack ? "/api/admin/payments/sync" : "/api/admin/orders/sync-store";
      const res = await fetch(endpoint, { method: "POST" });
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
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-brand-gold">Admin · finance</p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Payments</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-300">Review transactions, reconcile store handoffs, and verify provider references.</p>
        </div>
        <button type="button" onClick={() => void syncStore(true)} disabled={busy} title="Sync DataMart store transactions and verify Paystack payments" aria-label="Sync store transactions and verify Paystack" className="btn-gold min-h-11 inline-flex items-center gap-2">
          <svg aria-hidden="true" className={`h-4 w-4 shrink-0 ${busy ? "animate-spin" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 11a8.1 8.1 0 0 0-14.9-4L3 9" />
            <path d="M3 4v5h5" />
            <path d="M4 13a8.1 8.1 0 0 0 14.9 4L21 15" />
            <path d="M21 20v-5h-5" />
          </svg>
          <span>{busy ? "Syncing…" : "Sync store + Paystack"}</span>
        </button>
      </header>

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Payment summary">
        <SummaryTile label="Transactions" value={rows.length.toLocaleString("en-GB")} detail="Intents and aggregate checkouts" tone="gold" />
        <SummaryTile label="Verified" value={verifiedRows.length.toLocaleString("en-GB")} detail="Provider-confirmed payments" tone="green" />
        <SummaryTile label="Not verified" value={notVerifiedCount.toLocaleString("en-GB")} detail="Includes pending and failed checks" tone="amber" />
        <SummaryTile label="Verified value" value={formatGHC(verifiedValueMinor)} detail="Total verified amount" tone="blue" />
      </section>

      <section className="admin-card space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-white">Transaction ledger</h2>
            <p className="mt-1 text-xs text-slate-400">{visibleRows.length} shown · {rows.length} total</p>
          </div>
          <div className="grid w-full gap-2 sm:flex sm:w-auto">
            <label className="grid min-w-0 grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-2 text-xs font-semibold text-slate-300 sm:flex sm:items-center">
              <span>Status</span>
              <select aria-label="Filter payments by status" className="input-dark min-w-0 !w-full !py-2 sm:!w-auto sm:!min-w-36" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                <option value="all">All statuses</option>
                {statuses.map((status) => <option key={status} value={status}>{status.replace(/_/g, " ")}</option>)}
              </select>
            </label>
            <label className="grid min-w-0 grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-2 text-xs font-semibold text-slate-300 sm:flex sm:items-center">
              <span>Provider</span>
              <select aria-label="Filter payments by provider" className="input-dark min-w-0 !w-full !py-2 sm:!w-auto sm:!min-w-32" value={providerFilter} onChange={(event) => setProviderFilter(event.target.value)}>
                <option value="all">All providers</option>
                {providers.map((provider) => <option key={provider} value={provider}>{provider.replace(/_/g, " ")}</option>)}
              </select>
            </label>
          </div>
        </div>
        {note ? <p role="status" aria-live="polite" className="rounded-xl border border-brand-gold/20 bg-brand-gold/10 px-4 py-3 text-sm font-semibold text-brand-goldHover">{note}</p> : null}

        {busy && rows.length === 0 ? <div className="space-y-3" aria-label="Loading payments"><div className="h-20 animate-pulse rounded-2xl bg-white/5" /><div className="h-20 animate-pulse rounded-2xl bg-white/5" /></div> : null}
        {!busy && visibleRows.length === 0 ? <div className="rounded-2xl border border-dashed border-white/15 px-5 py-10 text-center"><p className="font-bold text-white">{rows.length ? "No transactions match these filters." : "No payment records yet."}</p><p className="mt-1 text-sm text-slate-400">Try another filter or sync store transactions.</p></div> : null}

        {visibleRows.length > 0 ? <>
          <div className="space-y-3 md:hidden">
            {visibleRows.map((payment) => <article key={payment.id} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Order reference</p><p className="mt-1 truncate font-extrabold text-white">{payment.reference}</p></div>
                <PaymentPill status={payment.status} />
              </div>
              <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-4">
                <Detail label="Amount" value={formatGHC(payment.amountMinor)} strong />
                <Detail label="Provider" value={<Badge tone={payment.provider === "paystack" ? "success" : "info"}>{payment.provider.replace(/_/g, " ")}</Badge>} />
                <Detail label="Recipient" value={payment.recipient} />
                <Detail label="Verified" value={payment.verifiedAt ? new Date(payment.verifiedAt).toLocaleString("en-GB") : "Not verified"} />
                <div className="col-span-2 min-w-0"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">Provider reference</p><p className="mt-1 break-all font-mono text-xs text-slate-200">{payment.providerReference}</p></div>
              </div>
              <div className="mt-4 flex justify-end border-t border-white/10 pt-3">
                {payment.status === "payment_verified" ? <span className="text-xs font-semibold text-slate-400">Verified</span> : <button type="button" onClick={() => void verify(payment.providerReference)} disabled={verifying === payment.providerReference} className="btn-outline btn-sm min-h-10">{verifying === payment.providerReference ? "Verifying…" : "Verify payment"}</button>}
              </div>
            </article>)}
          </div>

          <div className="hidden overflow-x-auto rounded-2xl border border-white/10 md:block">
            <table className="w-full min-w-[900px]">
              <thead className="border-b border-white/10 bg-white/5"><tr><th className="th">Provider reference</th><th className="th">Order</th><th className="th">Recipient</th><th className="th">Amount</th><th className="th">Provider</th><th className="th">Status</th><th className="th">Verified</th><th className="th text-right">Action</th></tr></thead>
              <tbody className="divide-y divide-white/10">
                {visibleRows.map((payment) => <tr key={payment.id} className="transition hover:bg-white/5">
                  <td className="td max-w-52 break-all font-mono text-xs">{payment.providerReference}</td>
                  <td className="td font-semibold">{payment.reference}</td>
                  <td className="td">{payment.recipient}</td>
                  <td className="td font-semibold">{formatGHC(payment.amountMinor)}</td>
                  <td className="td"><Badge tone={payment.provider === "paystack" ? "success" : "info"}>{payment.provider.replace(/_/g, " ")}</Badge></td>
                  <td className="td"><PaymentPill status={payment.status} /></td>
                  <td className="td text-xs">{payment.verifiedAt ? new Date(payment.verifiedAt).toLocaleString("en-GB") : "—"}</td>
                  <td className="td text-right">{payment.status === "payment_verified" ? <span className="text-xs text-slate-400">Verified</span> : <button type="button" onClick={() => void verify(payment.providerReference)} disabled={verifying === payment.providerReference} className="btn-outline btn-sm">{verifying === payment.providerReference ? "Verifying…" : "Verify"}</button>}</td>
                </tr>)}
              </tbody>
            </table>
          </div>
        </> : null}
      </section>

      <p className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 text-xs leading-relaxed text-slate-400 sm:p-5">
        The Sync store + Paystack action checks pending Paystack intents and bulk references alongside DataMart store transactions. Paystack success still requires an exact provider reference, amount and currency; DataMart handoffs require explicit successful payment status, completed order status and an exact amount match. Delivery status alone is not payment proof. Reseller earnings are credited only after verified payment and completed fulfilment.
      </p>
    </div>
  );
}

function SummaryTile({ label, value, detail, tone }: { label: string; value: string; detail: string; tone: "gold" | "green" | "amber" | "blue" }) {
  const accent = { gold: "text-brand-gold", green: "text-emerald-300", amber: "text-amber-300", blue: "text-sky-300" }[tone];
  const accentBorder = { gold: "border-t-brand-gold", green: "border-t-emerald-400", amber: "border-t-amber-400", blue: "border-t-sky-400" }[tone];
  return <article className={`admin-card min-w-0 border-t-2 p-4 sm:p-5 ${accentBorder}`}><p className="text-xs font-bold text-slate-400">{label}</p><p className={`mt-2 truncate text-xl font-black sm:text-2xl ${accent}`}>{value}</p><p className="mt-1 text-[11px] leading-relaxed text-slate-500">{detail}</p></article>;
}

function Detail({ label, value, strong = false }: { label: string; value: React.ReactNode; strong?: boolean }) {
  return <div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</p><div className={`mt-1 break-words text-sm ${strong ? "font-extrabold text-white" : "font-medium text-slate-200"}`}>{value}</div></div>;
}
