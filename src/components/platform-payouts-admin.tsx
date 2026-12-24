"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { formatGHC } from "@/lib/money";
import { detectNetwork, normalizeGhanaPhone } from "@/lib/phone";

type Reseller = { id: string; storeName: string | null; username: string; code: string };
type Payout = {
  id: string;
  kind: string;
  method: string;
  amountMinor: number;
  momoNetwork: string;
  recipientPhone: string;
  recipientName: string | null;
  status: string;
  adminNote: string | null;
  payoutReference: string | null;
  createdAt: string;
  reseller: { storeName: string | null; username: string; code: string } | null;
};
type PayoutSummary = { total: number; pending: number; paid: number; failed: number; paidMinor: number; awaitingMinor: number };
const EMPTY_SUMMARY: PayoutSummary = { total: 0, pending: 0, paid: 0, failed: 0, paidMinor: 0, awaitingMinor: 0 };

const STATUS_STYLE: Record<string, string> = {
  pending: "bg-amber-500/15 text-amber-200",
  processing: "bg-sky-500/15 text-sky-200",
  review: "bg-orange-500/15 text-orange-200",
  paid: "bg-emerald-500/15 text-emerald-200",
  failed: "bg-red-500/15 text-red-200",
  rejected: "bg-white/10 text-slate-300",
};
const STATUS_LABEL: Record<string, string> = { pending: "Requested", processing: "Processing", review: "Needs review", paid: "Successful", failed: "Failed", rejected: "Cancelled" };

function SummaryCard({ label, value, note }: { label: string; value: string; note?: string }) {
  const accent = label.includes("Failed") ? "border-rose-400/20 bg-rose-400/[0.04]" : label.includes("Awaiting") ? "border-amber-300/20 bg-amber-300/[0.04]" : "border-emerald-300/15 bg-emerald-300/[0.035]";
  return (
    <div className={`admin-card relative min-h-24 overflow-hidden border p-3 sm:p-3.5 ${accent}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0"><p className="text-[9px] font-extrabold uppercase tracking-[0.13em] text-slate-400">{label}</p><p className="mt-1.5 text-lg font-black leading-none text-white sm:text-xl">{value}</p>{note ? <p className="mt-1 text-[10px] text-slate-400">{note}</p> : null}</div>
        <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.045] font-mono text-[10px] font-black text-brand-goldLight">{label.startsWith("Amount") ? "G" : label.startsWith("Awaiting") ? "…" : label.startsWith("Failed") ? "!" : "Σ"}</span>
      </div>
    </div>
  );
}

export function PlatformPayoutsAdmin() {
  const router = useRouter();
  const [rows, setRows] = useState<Payout[]>([]);
  const [summary, setSummary] = useState<PayoutSummary>(EMPTY_SUMMARY);
  const [resellers, setResellers] = useState<Reseller[]>([]);
  const [kind, setKind] = useState<"platform" | "reseller">("platform");
  const [method, setMethod] = useState<"manual" | "datamart">("manual");
  const [resellerId, setResellerId] = useState("");
  const [amountGhs, setAmountGhs] = useState("");
  const [momoPhone, setMomoPhone] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [manualReference, setManualReference] = useState("");
  const [noteText, setNoteText] = useState("");
  const [balanceOverride, setBalanceOverride] = useState(false);
  const [confirmDataMart, setConfirmDataMart] = useState(false);
  const [historyFilter, setHistoryFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const normalizedPhone = useMemo(() => normalizeGhanaPhone(momoPhone), [momoPhone]);
  const detectedNetwork = normalizedPhone ? detectNetwork(normalizedPhone) : null;
  const visiblePayouts = rows.filter((row) => historyFilter === "all" || (historyFilter === "pending" ? ["pending", "processing", "review"].includes(row.status) : historyFilter === "manual" || historyFilter === "datamart" ? row.method === historyFilter : row.status === historyFilter));

  async function load() {
    try {
      const response = await fetch("/api/admin/platform-payouts", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not load payouts");
      setRows(data.payouts ?? []);
      setResellers(data.resellers ?? []);
      setSummary(data.summary ?? EMPTY_SUMMARY);
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : "Could not load payouts" });
    }
  }

  useEffect(() => { void load(); }, []);

  async function submit() {
    setBusy(true);
    setMessage(null);
    try {
      if (method === "datamart" && !window.confirm(`Send GHS ${amountGhs} from the DataMart developer wallet to ${momoPhone}? The provider may charge fees and enforce its own wallet limits.`)) return;
      const response = await fetch("/api/admin/platform-payouts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind,
          method,
          resellerId: kind === "reseller" ? resellerId : undefined,
          amountGhs,
          momoPhone,
          recipientName: recipientName || undefined,
          payoutReference: manualReference || undefined,
          note: noteText || undefined,
          balanceOverride,
          confirmDataMart,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not create payout");
      setMessage({ ok: Boolean(data.dispatch?.ok), text: data.dispatch?.message ?? "Payout recorded." });
      setAmountGhs("");
      setMomoPhone("");
      setRecipientName("");
      setManualReference("");
      setNoteText("");
      setBalanceOverride(false);
      setConfirmDataMart(false);
      await load();
      router.refresh();
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : "Could not create payout" });
    } finally {
      setBusy(false);
    }
  }

  async function act(id: string, action: "mark_paid" | "reject" | "refresh") {
    const payout = rows.find((row) => row.id === id);
    if (!payout) return;
    let payoutReference = payout.payoutReference ?? "";
    let note = "";
    let confirmNoTransfer = false;
    let confirmProviderPaid = false;
    if (action === "mark_paid") {
      if (!window.confirm(`Confirm that GHS ${formatGHC(payout.amountMinor)} has actually been paid to ${payout.recipientPhone}?`)) return;
      if (payout.method === "datamart") {
        if (payout.status === "review") {
          const reference = window.prompt("Reconcile with DataMart and enter the confirmed payout reference (required):", payoutReference);
          if (!reference?.trim()) {
            setMessage({ ok: false, text: "A confirmed DataMart payout reference is required to resolve this ambiguous transfer as paid." });
            return;
          }
          payoutReference = reference.trim();
          confirmProviderPaid = true;
          note = "Manually reconciled against DataMart provider evidence by admin.";
        } else {
          payoutReference = window.prompt("Enter the confirmed DataMart payout reference (if available):", payoutReference) ?? "";
          note = "Manually reconciled by admin after confirming the payout.";
        }
      }
    } else if (action === "reject") {
      const prompt = payout.method === "datamart" && payout.status === "review"
        ? "Have you independently confirmed with DataMart that no transfer was made? Confirming releases the reseller's reserved balance. Do not continue if the outcome is unknown."
        : "Close this payout record as rejected? No transfer will be recorded as paid.";
      if (!window.confirm(prompt)) return;
      confirmNoTransfer = payout.method === "datamart" && payout.status === "review";
    }
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/admin/platform-payouts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action, payoutReference: payoutReference || undefined, note: note || undefined, confirmNoTransfer, confirmProviderPaid }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not update payout");
      setMessage({ ok: true, text: action === "refresh" ? (data.detail ?? "DataMart status refreshed.") : `Payout marked ${data.status}.` });
      await load();
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : "Could not update payout" });
    } finally {
      setBusy(false);
    }
  }

  async function removePayout(payout: Payout) {
    if (!["pending", "failed", "rejected"].includes(payout.status)) {
      setMessage({ ok: false, text: "Paid or in-progress transfers cannot be deleted." });
      return;
    }
    if (!window.confirm(`Delete this ${formatGHC(payout.amountMinor)} payout record for ${payout.recipientPhone}? It will be removed from this history view and retained in the audit log.`)) return;
    setBusy(true); setMessage(null);
    try {
      const response = await fetch(`/api/admin/platform-payouts?id=${encodeURIComponent(payout.id)}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not delete payout record.");
      setMessage({ ok: true, text: "Payout record deleted and audit snapshot retained." });
      await load();
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : "Could not delete payout record." });
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-4">
      <section className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3 xl:grid-cols-6" aria-label="Payout overview">
        <SummaryCard label="Total payouts" value={String(summary.total)} />
        <SummaryCard label="Awaiting payment" value={String(summary.pending)} note={formatGHC(summary.awaitingMinor)} />
        <SummaryCard label="Successful" value={String(summary.paid)} note={formatGHC(summary.paidMinor)} />
        <SummaryCard label="Failed / cancelled" value={String(summary.failed)} />
        <SummaryCard label="Amount paid" value={formatGHC(summary.paidMinor)} />
        <SummaryCard label="Awaiting amount" value={formatGHC(summary.awaitingMinor)} />
      </section>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
        <section className="admin-card relative overflow-hidden border border-brand-gold/15 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><p className="text-[9px] font-extrabold uppercase tracking-[0.17em] text-brand-goldLight">Transfer console</p><h2 className="mt-1 text-base font-extrabold text-white">Create a payout record</h2></div>
            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider text-slate-300">Manual-first</span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-[10px] text-slate-400">
            <div className="rounded-lg border border-white/[0.07] bg-black/10 px-2.5 py-2"><span className="mr-1.5 font-mono font-black text-brand-goldLight">01</span>Choose recipient and method</div>
            <div className="rounded-lg border border-white/[0.07] bg-black/10 px-2.5 py-2"><span className="mr-1.5 font-mono font-black text-brand-goldLight">02</span>Confirm before a real transfer</div>
          </div>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="label-dark">Beneficiary type</span>
              <select className="input-dark" value={kind} onChange={(event) => { setKind(event.target.value as "platform" | "reseller"); setBalanceOverride(false); }}>
                <option value="platform">Platform / company</option>
                <option value="reseller">Selected reseller</option>
              </select>
            </label>
            <label className="block">
              <span className="label-dark">Transfer handling</span>
              <select className="input-dark" value={method} onChange={(event) => { setMethod(event.target.value as "manual" | "datamart"); setConfirmDataMart(false); }}>
                <option value="manual">Manual transfer record</option>
                <option value="datamart">Send via DataMart API</option>
              </select>
            </label>
            {kind === "reseller" ? (
              <label className="block sm:col-span-2">
                <span className="label-dark">Reseller beneficiary</span>
                <select className="input-dark" value={resellerId} onChange={(event) => setResellerId(event.target.value)}>
                  <option value="">Select a reseller</option>
                  {resellers.map((reseller) => <option key={reseller.id} value={reseller.id}>{reseller.storeName ?? `@${reseller.username}`} · {reseller.code}</option>)}
                </select>
              </label>
            ) : null}
            <label className="block">
              <span className="label-dark">Amount (GHS)</span>
              <input className="input-dark" type="number" inputMode="decimal" min={method === "datamart" ? "10.00" : "0.01"} step="0.01" value={amountGhs} onChange={(event) => setAmountGhs(event.target.value)} placeholder={method === "datamart" ? "Minimum GHS 10.00" : "Any positive amount"} />
            </label>
            <label className="block">
              <span className="label-dark">MoMo number</span>
              <input className="input-dark" type="tel" inputMode="tel" autoComplete="tel" maxLength={30} value={momoPhone} onChange={(event) => setMomoPhone(event.target.value)} placeholder="024 123 4567 or +233 24 123 4567" />
              <span className="mt-1 block text-xs text-slate-400">{detectedNetwork ? `Detected network: ${detectedNetwork}` : "Local, +233, or 00233 formats accepted; spaces and punctuation are okay."}</span>
            </label>
            <label className="block">
              <span className="label-dark">Recipient name (optional)</span>
              <input className="input-dark" value={recipientName} onChange={(event) => setRecipientName(event.target.value)} maxLength={120} placeholder="Name on the MoMo account" />
            </label>
            <label className="block">
              <span className="label-dark">Admin note (optional)</span>
              <input className="input-dark" value={noteText} onChange={(event) => setNoteText(event.target.value)} maxLength={700} placeholder="Reason or reference" />
            </label>
            {method === "manual" ? <label className="block">
              <span className="label-dark">Payout reference (if known)</span>
              <input className="input-dark" value={manualReference} onChange={(event) => setManualReference(event.target.value)} maxLength={180} placeholder="Mobile Money transfer reference" />
            </label> : null}
          </div>

          {kind === "reseller" ? (
            <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-400/20 bg-amber-400/5 p-3 text-xs text-amber-100">
              <input type="checkbox" checked={balanceOverride} onChange={(event) => setBalanceOverride(event.target.checked)} className="mt-0.5 accent-amber-400" />
              <span><strong>Allow payout to exceed current earned balance.</strong> Any completed payout is debited to this reseller ledger and may make its balance negative.</span>
            </label>
          ) : null}
          {method === "datamart" ? (
            <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-red-400/25 bg-red-400/5 p-3 text-xs text-red-100">
              <input type="checkbox" checked={confirmDataMart} onChange={(event) => setConfirmDataMart(event.target.checked)} className="mt-0.5 accent-red-400" />
              <span><strong>Confirm real payout.</strong> Submitting calls the DataMart withdrawal API and attempts to transfer money from the developer wallet. Provider limits, balance and fees apply.</span>
            </label>
          ) : null}
          <button onClick={submit} disabled={busy || !amountGhs || !momoPhone || (kind === "reseller" && !resellerId) || (method === "datamart" && !confirmDataMart)} className="btn-gold mt-4 w-full sm:w-auto">
            {busy ? "Submitting…" : method === "datamart" ? "Send real DataMart payout" : "Record manual payout request"}
          </button>
          {message ? <p role="status" className={`mt-3 text-sm font-semibold ${message.ok ? "text-emerald-300" : "text-red-300"}`}>{message.text}</p> : null}
        </section>

        <section className="admin-card overflow-hidden border border-white/10 p-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
            <div><h2 className="font-extrabold text-white">Payout history</h2><p className="text-[11px] text-slate-400">{visiblePayouts.length} latest record{visiblePayouts.length === 1 ? "" : "s"}</p></div>
            <div className="flex min-w-0 flex-wrap items-center gap-2"><button type="button" disabled={busy} onClick={() => void load()} className="btn-outline-dark btn-sm">Refresh</button><select aria-label="Filter payout history" className="input-dark !w-auto !max-w-full !py-2" value={historyFilter} onChange={(event) => setHistoryFilter(event.target.value)}><option value="all">All records</option><option value="pending">Open / processing</option><option value="paid">Successful</option><option value="failed">Failed</option><option value="rejected">Cancelled / rejected</option><option value="manual">Manual</option><option value="datamart">DataMart API</option></select></div>
          </div>
          <div className="space-y-2 p-3 sm:p-4">
            {visiblePayouts.map((row) => {
              const canResolve = row.status === "pending" || row.status === "review";
              const canDelete = ["pending", "failed", "rejected"].includes(row.status);
              return <article key={row.id} className={`rounded-xl border border-white/10 border-l-2 p-3 sm:p-4 ${row.status === "paid" ? "border-l-emerald-400" : row.status === "failed" || row.status === "rejected" ? "border-l-rose-400" : row.status === "review" ? "border-l-orange-300" : "border-l-amber-300"} bg-white/[0.03]`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0"><p className="text-[11px] text-slate-400">{new Date(row.createdAt).toLocaleString("en-GB")}</p><h3 className="mt-0.5 truncate text-sm font-bold text-white">{row.kind === "reseller" ? row.reseller?.storeName ?? `@${row.reseller?.username ?? "reseller"}` : "Platform / company"}</h3><p className="mt-0.5 text-xs text-slate-300">{row.momoNetwork} · {row.recipientPhone}{row.recipientName ? ` · ${row.recipientName}` : ""}</p></div>
                  <div className="shrink-0 text-right"><p className="text-lg font-extrabold text-brand-goldHover">{formatGHC(row.amountMinor)}</p><span className={`chip mt-1 ${STATUS_STYLE[row.status] ?? "bg-white/10 text-slate-300"}`}>{STATUS_LABEL[row.status] ?? row.status}</span></div>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/10 pt-2 text-[11px] text-slate-400"><span>{row.method === "datamart" ? "DataMart API" : "Manual"}</span>{row.payoutReference ? <span className="break-all">Ref: {row.payoutReference}</span> : null}{row.adminNote ? <span className="max-w-full break-words">{row.status === "failed" || row.status === "review" ? "Reason: " : "Note: "}{row.adminNote}</span> : null}</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {canResolve ? <button disabled={busy} onClick={() => void act(row.id, "mark_paid")} className="btn-gold btn-sm">{row.method === "datamart" && row.status === "review" ? "Reconcile + confirm paid" : "Confirm paid"}</button> : null}
                  {["processing", "review"].includes(row.status) && row.method === "datamart" && row.payoutReference ? <button disabled={busy} onClick={() => void act(row.id, "refresh")} className="btn-outline-dark btn-sm">Refresh status</button> : null}
                  {canResolve ? <button disabled={busy} onClick={() => void act(row.id, "reject")} className="btn-ghost-dark btn-sm">{row.method === "datamart" && row.status === "review" ? "Confirm no transfer" : "Reject / close"}</button> : null}
                  {canDelete ? <button disabled={busy} onClick={() => void removePayout(row)} className="btn-ghost-dark btn-sm text-red-300">Delete</button> : null}
                </div>
              </article>;
            })}
            {visiblePayouts.length === 0 ? <p className="rounded-xl border border-dashed border-white/15 p-5 text-center text-xs text-slate-400">No payouts match this filter.</p> : null}
          </div>
        </section>
      </div>
    </div>
  );
}
