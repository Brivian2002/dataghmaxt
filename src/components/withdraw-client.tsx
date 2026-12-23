"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatGHC } from "@/lib/money";
import { WITHDRAWAL_TIME_ZONE } from "@/lib/withdrawal-window";

interface Request { id: string; amountMinor: number; momoNetwork: string; recipientPhone: string; recipientName: string | null; status: string; adminNote: string | null; payoutReference: string | null; createdAt: string; }
const STATUS_STYLES: Record<string, string> = { pending: "bg-amber-500/15 text-amber-300", approved: "bg-sky-500/15 text-sky-300", queued: "bg-violet-500/15 text-violet-300", processing: "bg-sky-500/15 text-sky-300", review: "bg-orange-500/15 text-orange-300", paid: "bg-emerald-500/15 text-emerald-300", rejected: "bg-red-500/15 text-red-300", failed: "bg-red-500/15 text-red-300", cancelled: "bg-white/10 text-slate-300" };

export function WithdrawClient({ availableMinor }: { availableMinor: number }) {
  const router = useRouter();
  const [amountCedis, setAmountCedis] = useState("");
  const [momoPhone, setMomoPhone] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [requests, setRequests] = useState<Request[]>([]);

  async function load() {
    const res = await fetch("/api/reseller/withdrawals", { cache: "no-store" });
    const data = await res.json();
    if (res.ok) setRequests(data.requests ?? []);
  }
  useEffect(() => { void load(); const timer = window.setInterval(() => void load(), 60_000); return () => window.clearInterval(timer); }, []);

  async function submit() {
    setBusy(true); setNote(null);
    try {
      const res = await fetch("/api/reseller/withdrawals", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amountCedis: Number(amountCedis), momoPhone, recipientName: recipientName || undefined }) });
      const data = await res.json();
      if (!res.ok) { setNote({ ok: false, text: data.error ?? "Withdrawal request failed" }); await load(); return; }
      setNote({ ok: true, text: "Request submitted. Your balance has been reserved." });
      setAmountCedis(""); await load(); router.refresh();
    } catch { setNote({ ok: false, text: "Could not submit the request. Please try again." }); }
    finally { setBusy(false); }
  }

  const amountMinor = Math.round(Number(amountCedis) * 100);
  const belowMinimum = availableMinor < 1000;
  const amountExceedsBalance = Number.isFinite(amountMinor) && amountMinor > availableMinor;
  const canSubmit = !busy && !belowMinimum && Number.isFinite(amountMinor) && amountMinor >= 1000 && !amountExceedsBalance && Boolean(momoPhone.trim());
  return <div className="grid gap-5 xl:grid-cols-[minmax(300px,390px)_1fr]">
    <section className="admin-card overflow-hidden">
      <div className="border-b border-white/10 bg-gradient-to-br from-brand-navy to-[#183b61] p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3"><div><p className="text-[10px] font-black uppercase tracking-[0.18em] text-brand-goldLight">Payouts</p><h2 className="mt-1 text-2xl font-black text-white">Withdraw earnings</h2></div><span className="rounded-full bg-emerald-400/15 px-2.5 py-1 text-[10px] font-bold text-emerald-200">Anytime</span></div>
        <div className="mt-5 flex items-end justify-between gap-4"><div><p className="text-xs text-blue-200">Available balance</p><p className="mt-1 text-3xl font-black text-white">{formatGHC(availableMinor)}</p></div><div className="text-right"><p className="text-xs text-blue-200">Minimum</p><p className="mt-1 text-xl font-black text-brand-goldLight">GH₵10</p></div></div>
      </div>
      <div className="p-5 sm:p-6">
        <div className="mb-5 flex items-center justify-between"><h3 className="font-extrabold text-white">Request payout</h3><span className="text-[11px] text-slate-500">{WITHDRAWAL_TIME_ZONE}</span></div>
        <div className="space-y-4">
          <label className="block"><span className="label">Amount (GHS)</span><input className="input" inputMode="decimal" type="number" min="10" max={(availableMinor / 100).toFixed(2)} step="0.01" value={amountCedis} onChange={(e) => setAmountCedis(e.target.value)} placeholder="50.00" />{belowMinimum ? <span className="mt-1 block text-xs text-amber-200">You need {formatGHC(1000 - availableMinor)} more.</span> : amountExceedsBalance ? <span className="mt-1 block text-xs text-amber-200">Maximum: {formatGHC(availableMinor)}.</span> : null}</label>
          <label className="block"><span className="label">MoMo number</span><input className="input" inputMode="tel" value={momoPhone} onChange={(e) => setMomoPhone(e.target.value)} placeholder="024 123 4567" /></label>
          <label className="block"><span className="label">Account name <span className="font-normal normal-case tracking-normal text-slate-500">(optional)</span></span><input className="input" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} placeholder="Name on MoMo" /></label>
          <button onClick={() => void submit()} disabled={!canSubmit} className="btn-gold w-full py-3 disabled:cursor-not-allowed disabled:opacity-50">{busy ? "Submitting…" : belowMinimum ? "GH₵10 minimum required" : "Request withdrawal"}</button>
          {note ? <p role="status" className={`rounded-xl px-3 py-2.5 text-xs font-semibold ${note.ok ? "bg-emerald-400/10 text-emerald-300" : "bg-red-400/10 text-red-300"}`}>{note.text}</p> : null}
        </div>
        <p className="mt-5 border-t border-white/10 pt-4 text-xs leading-relaxed text-slate-500">Manual MoMo payout. Your amount stays reserved until the request is paid or rejected.</p>
      </div>
    </section>

    <section className="admin-card min-w-0 overflow-hidden">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-4 sm:px-5"><div><h2 className="font-extrabold text-white">Recent requests</h2><p className="mt-1 text-xs text-slate-500">{requests.length} shown</p></div><button className="btn-outline-dark btn-sm" onClick={() => { void load(); router.refresh(); }} disabled={busy}>Refresh</button></div>
      <div className="divide-y divide-white/10">{requests.map((r) => <div key={r.id} className="flex min-w-0 flex-col items-start gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5"><div className="w-full min-w-0 flex-1"><div className="flex min-w-0 flex-wrap items-baseline gap-x-2"><p className="text-base font-bold text-white">{formatGHC(r.amountMinor)}</p><span className="break-words text-xs text-slate-400">{r.momoNetwork} · {r.recipientPhone}</span></div><p className="mt-1 break-words text-xs text-slate-500">{new Date(r.createdAt).toLocaleString("en-GB", { timeZone: WITHDRAWAL_TIME_ZONE })} · {r.payoutReference ?? r.id.slice(-8).toUpperCase()}</p>{r.adminNote ? <p className="mt-2 break-words text-xs text-slate-300">{r.adminNote}</p> : null}</div><span className={`chip capitalize shrink-0 ${STATUS_STYLES[r.status] ?? "bg-white/10 text-slate-300"}`}>{r.status === "pending" || r.status === "queued" ? "Awaiting payout" : r.status}</span></div>)}{!requests.length ? <div className="px-5 py-16 text-center"><p className="font-bold text-white">No requests yet</p><p className="mt-1 text-sm text-slate-500">Your payout history will appear here.</p></div> : null}</div>
    </section>
  </div>;
}
