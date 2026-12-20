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
    if (res.ok) {
      setRequests(data.requests ?? []);
    }
  }
  useEffect(() => { void load(); const timer = window.setInterval(() => void load(), 60_000); return () => window.clearInterval(timer); }, []);

  async function submit() {
    setBusy(true); setNote(null);
    try {
      const res = await fetch("/api/reseller/withdrawals", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amountCedis: Number(amountCedis), momoPhone, recipientName: recipientName || undefined }) });
      const data = await res.json();
      if (!res.ok) { setNote({ ok: false, text: data.error ?? "Withdrawal request failed" }); await load(); return; }
      setNote({ ok: true, text: "Request added to the manual payout queue. The amount is reserved from your available balance while the admin sends it." });
      setAmountCedis(""); await load(); router.refresh();
    } catch { setNote({ ok: false, text: "Could not submit the request. Please try again." }); }
    finally { setBusy(false); }
  }

  const isOpen = true;
  const amountMinor = Math.round(Number(amountCedis) * 100);
  const belowMinimum = availableMinor < 1000;
  const amountExceedsBalance = Number.isFinite(amountMinor) && amountMinor > availableMinor;
  const canSubmit = !busy && isOpen && !belowMinimum && Number.isFinite(amountMinor) && amountMinor >= 1000 && !amountExceedsBalance && Boolean(momoPhone.trim());
  return <div className="grid gap-5 xl:grid-cols-[minmax(280px,360px)_1fr]">
    <section className="admin-card p-4 sm:p-5">
      <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/[0.08] p-4">
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 text-xs font-extrabold tracking-[0.16em] text-emerald-300"><span className="h-2 w-2 rounded-full bg-emerald-400" />AVAILABLE</span>
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Requests accepted anytime</span>
        </div>
        <p className="mt-4 text-2xl font-black tracking-tight text-white sm:text-3xl">Withdraw whenever you need</p>
        <p className="mt-1 text-xs text-slate-400">Your request enters the manual payout queue immediately.</p>
        <div className="mt-4 border-t border-white/10 pt-3 text-[11px] text-slate-300"><span>Ghana time · {WITHDRAWAL_TIME_ZONE}</span></div>
      </div>
      <p className="mt-3 text-xs text-slate-400">Requests are added to a manual payout queue. The amount is reserved from your available balance while it is waiting. After the admin sends your MoMo payment and marks it paid, it moves to Withdrawn and your remaining balance is recalculated. No automatic DataMart withdrawal is made.</p>
      <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Withdrawal information"><span className="chip bg-white/[0.06] text-slate-300">Minimum GH₵10</span><span className="chip bg-white/[0.06] text-slate-300">Mobile Money</span><span className="chip bg-white/[0.06] text-slate-300">Any time</span><span className="chip bg-white/[0.06] text-slate-300">Manual admin payout</span></div>
      <p className="mt-4 text-sm font-extrabold text-white">Request a withdrawal</p>
      <div className="mt-4 space-y-4">
        <label className="block"><span className="label">Amount (GHS)</span><input className="input" inputMode="decimal" type="number" min="10" max={(availableMinor / 100).toFixed(2)} step="0.01" value={amountCedis} onChange={(e) => setAmountCedis(e.target.value)} placeholder="e.g. 50" /><span className="mt-1 block text-xs text-brand-muted">Available balance: {formatGHC(availableMinor)}</span>{belowMinimum ? <span className="mt-1 block text-xs font-semibold text-amber-200">Earn {formatGHC(1000 - availableMinor)} more to reach the GH₵10 minimum.</span> : amountExceedsBalance ? <span className="mt-1 block text-xs font-semibold text-amber-200">Enter no more than your available balance of {formatGHC(availableMinor)}.</span> : null}</label>
        <label className="block"><span className="label">MoMo number</span><input className="input" inputMode="tel" value={momoPhone} onChange={(e) => setMomoPhone(e.target.value)} placeholder="e.g. 024 123 4567" /><span className="mt-1 block text-xs text-brand-muted">Network is detected automatically.</span></label>
        <label className="block"><span className="label">Account name (optional)</span><input className="input" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} placeholder="Name registered on MoMo" /></label>
        <button onClick={() => void submit()} disabled={!canSubmit} className="btn-gold w-full disabled:cursor-not-allowed disabled:opacity-50">{busy ? "Submitting…" : belowMinimum ? "GH₵10 minimum required" : "Request withdrawal"}</button>
        {note ? <p role="status" className={`text-xs font-semibold ${note.ok ? "text-emerald-300" : "text-red-300"}`}>{note.text}</p> : null}
      </div>
    </section>
    <section className="admin-card overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3"><div><h2 className="font-extrabold text-white">Your requests</h2><p className="text-xs text-slate-400">{requests.length} most recent</p></div><button className="btn-outline-dark btn-sm" onClick={() => { void load(); router.refresh(); }} disabled={busy}>Refresh balance & requests</button></div>
      <div className="divide-y divide-white/10">{requests.map((r) => <div key={r.id} className="grid gap-2 px-4 py-3 sm:grid-cols-[1fr_auto] sm:items-center"><div><div className="flex flex-wrap items-baseline gap-x-2"><p className="text-sm font-bold text-white">{formatGHC(r.amountMinor)}</p><span className="text-xs text-slate-400">{r.momoNetwork} · {r.recipientName ? `${r.recipientName} · ` : ""}{r.recipientPhone}</span></div><p className="mt-1 text-xs text-slate-500">{new Date(r.createdAt).toLocaleString("en-GB", { timeZone: WITHDRAWAL_TIME_ZONE })} Ghana time · Ref {r.payoutReference ?? r.id.slice(-8).toUpperCase()}</p>{r.adminNote ? <p className="mt-1 text-xs text-slate-300">Admin response: {r.adminNote}</p> : null}</div><span className={`chip w-fit capitalize ${STATUS_STYLES[r.status] ?? "bg-white/10 text-slate-300"}`}>{r.status === "pending" ? "Awaiting manual payout" : r.status === "queued" ? "Awaiting manual payout" : r.status}</span></div>)}{!requests.length ? <p className="px-4 py-8 text-center text-sm text-slate-400">No withdrawal requests yet.</p> : null}</div>
    </section>
  </div>;
}
