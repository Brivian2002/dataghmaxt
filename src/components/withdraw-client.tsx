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
      setNote({ ok: true, text: "Withdrawal request received. Your amount is reserved and the admin payout queue has been updated." });
      setAmountCedis(""); await load(); router.refresh();
    } catch { setNote({ ok: false, text: "Could not submit the request. Please try again." }); }
    finally { setBusy(false); }
  }

  const amountMinor = Math.round(Number(amountCedis) * 100);
  const belowMinimum = availableMinor < 1000;
  const amountExceedsBalance = Number.isFinite(amountMinor) && amountMinor > availableMinor;
  const canSubmit = !busy && !belowMinimum && Number.isFinite(amountMinor) && amountMinor >= 1000 && !amountExceedsBalance && Boolean(momoPhone.trim());
  const latest = requests[0];
  return <div className="grid gap-5 xl:grid-cols-[minmax(320px,420px)_1fr]">
    <section className="admin-card overflow-hidden">
      <div className="bg-gradient-to-br from-brand-navy via-[#132b55] to-[#1e4b74] p-5 text-white sm:p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-brand-goldLight">Reseller payouts</p>
            <h1 className="mt-2 text-2xl font-black tracking-tight sm:text-3xl">Withdraw your earnings</h1>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-blue-100">Request a MoMo payout whenever your available balance is ready. There is no withdrawal time window.</p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-2 rounded-full border border-emerald-300/25 bg-emerald-400/15 px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-emerald-200"><span className="h-2 w-2 rounded-full bg-emerald-300" />Available anytime</span>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-white/10 bg-white/[0.08] p-4"><p className="text-[10px] font-bold uppercase tracking-wider text-blue-200">Available now</p><p className="mt-1 text-2xl font-black text-white">{formatGHC(availableMinor)}</p></div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.08] p-4"><p className="text-[10px] font-bold uppercase tracking-wider text-blue-200">Minimum payout</p><p className="mt-1 text-2xl font-black text-brand-goldLight">GH₵10</p></div>
        </div>
      </div>

      <div className="p-5 sm:p-6">
        <div className="mb-5 flex items-center justify-between gap-3"><div><h2 className="text-lg font-extrabold text-white">How it works</h2><p className="mt-1 text-xs text-slate-400">Simple, transparent payout handling.</p></div><span className="chip bg-emerald-400/10 text-emerald-300">{WITHDRAWAL_TIME_ZONE}</span></div>
        <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-1">
          <Step number="1" title="Submit" text="Choose an amount of at least GH₵10 and enter your MoMo details." />
          <Step number="2" title="Reserved" text="The amount is held from your available balance while the request is pending." />
          <Step number="3" title="Paid" text="The admin sends the MoMo payout and marks the request paid." />
        </div>
        <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.04] p-4 text-xs leading-relaxed text-slate-400"><span className="font-bold text-slate-200">Important:</span> This is a manual admin payout queue. No automatic DataMart withdrawal is made. Your balance is recalculated after approval, rejection, or payment.</div>

        <div className="mt-6 border-t border-white/10 pt-5">
          <div className="mb-4"><h2 className="text-lg font-extrabold text-white">Request a payout</h2><p className="mt-1 text-xs text-slate-400">Requests can be submitted at any time.</p></div>
          <div className="space-y-4">
            <label className="block"><span className="label">Amount (GHS)</span><input className="input" inputMode="decimal" type="number" min="10" max={(availableMinor / 100).toFixed(2)} step="0.01" value={amountCedis} onChange={(e) => setAmountCedis(e.target.value)} placeholder="e.g. 50" /><span className="mt-1 block text-xs text-slate-400">Available balance: {formatGHC(availableMinor)}</span>{belowMinimum ? <span className="mt-1 block text-xs font-semibold text-amber-200">Earn {formatGHC(1000 - availableMinor)} more to reach the GH₵10 minimum.</span> : amountExceedsBalance ? <span className="mt-1 block text-xs font-semibold text-amber-200">Enter no more than {formatGHC(availableMinor)}.</span> : null}</label>
            <label className="block"><span className="label">MoMo number</span><input className="input" inputMode="tel" value={momoPhone} onChange={(e) => setMomoPhone(e.target.value)} placeholder="e.g. 024 123 4567" /><span className="mt-1 block text-xs text-slate-400">Your network is detected automatically.</span></label>
            <label className="block"><span className="label">Account name <span className="font-normal normal-case tracking-normal text-slate-500">(optional)</span></span><input className="input" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} placeholder="Name registered on MoMo" /></label>
            <button onClick={() => void submit()} disabled={!canSubmit} className="btn-gold w-full py-3 disabled:cursor-not-allowed disabled:opacity-50">{busy ? "Submitting request…" : belowMinimum ? "GH₵10 minimum required" : "Submit withdrawal request"}</button>
            {note ? <p role="status" className={`rounded-xl border px-3 py-2.5 text-xs font-semibold ${note.ok ? "border-emerald-400/20 bg-emerald-400/10 text-emerald-300" : "border-red-400/20 bg-red-400/10 text-red-300"}`}>{note.text}</p> : null}
          </div>
        </div>
      </div>
    </section>

    <section className="admin-card min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-4 sm:px-5"><div><h2 className="font-extrabold text-white">Withdrawal activity</h2><p className="mt-1 text-xs text-slate-400">Track your recent payout requests and their status.</p></div><button className="btn-outline-dark btn-sm" onClick={() => { void load(); router.refresh(); }} disabled={busy}>Refresh</button></div>
      {latest ? <div className="border-b border-white/10 bg-brand-gold/[0.07] px-4 py-4 sm:px-5"><p className="text-[10px] font-black uppercase tracking-[0.16em] text-brand-goldLight">Latest request</p><div className="mt-2 flex flex-wrap items-end justify-between gap-3"><div><p className="text-2xl font-black text-white">{formatGHC(latest.amountMinor)}</p><p className="mt-1 text-xs text-slate-400">{latest.momoNetwork} · {latest.recipientPhone}</p></div><span className={`chip capitalize ${STATUS_STYLES[latest.status] ?? "bg-white/10 text-slate-300"}`}>{latest.status === "pending" ? "Awaiting payout" : latest.status}</span></div></div> : null}
      <div className="divide-y divide-white/10">{requests.map((r) => <div key={r.id} className="grid gap-3 px-4 py-4 sm:grid-cols-[1fr_auto] sm:items-center sm:px-5"><div className="min-w-0"><div className="flex flex-wrap items-baseline gap-x-2"><p className="text-sm font-bold text-white">{formatGHC(r.amountMinor)}</p><span className="text-xs text-slate-400">{r.momoNetwork} · {r.recipientName ? `${r.recipientName} · ` : ""}{r.recipientPhone}</span></div><p className="mt-1 text-xs text-slate-500">{new Date(r.createdAt).toLocaleString("en-GB", { timeZone: WITHDRAWAL_TIME_ZONE })} Ghana time · Ref {r.payoutReference ?? r.id.slice(-8).toUpperCase()}</p>{r.adminNote ? <p className="mt-2 rounded-lg bg-white/[0.04] px-2.5 py-2 text-xs text-slate-300">Admin: {r.adminNote}</p> : null}</div><span className={`chip w-fit capitalize ${STATUS_STYLES[r.status] ?? "bg-white/10 text-slate-300"}`}>{r.status === "pending" ? "Awaiting payout" : r.status === "queued" ? "Awaiting payout" : r.status}</span></div>)}{!requests.length ? <div className="px-5 py-14 text-center"><div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/[0.06] text-xl text-slate-400">₵</div><p className="mt-4 font-bold text-white">No withdrawal requests yet</p><p className="mt-1 text-sm text-slate-400">Your submitted payout requests will appear here.</p></div> : null}</div>
    </section>
  </div>;
}

function Step({ number, title, text }: { number: string; title: string; text: string }) {
  return <div className="flex gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-gold text-xs font-black text-brand-navy">{number}</span><div><p className="text-sm font-bold text-white">{title}</p><p className="mt-1 text-xs leading-relaxed text-slate-400">{text}</p></div></div>;
}
