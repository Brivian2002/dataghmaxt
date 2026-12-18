"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatGHC } from "@/lib/money";

interface Request { id: string; amountMinor: number; momoNetwork: string; recipientPhone: string; recipientName: string | null; status: string; adminNote: string | null; payoutReference: string | null; createdAt: string; }
interface WindowStatus { open: boolean; localTime: string; timezone: string; opensAt: string; closesAt: string; }
const STATUS_STYLES: Record<string, string> = { pending: "bg-amber-500/15 text-amber-300", approved: "bg-sky-500/15 text-sky-300", paid: "bg-emerald-500/15 text-emerald-300", rejected: "bg-red-500/15 text-red-300" };

export function WithdrawClient({ availableMinor }: { availableMinor: number }) {
  const router = useRouter();
  const [amountCedis, setAmountCedis] = useState("");
  const [momoPhone, setMomoPhone] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [requests, setRequests] = useState<Request[]>([]);
  const [windowStatus, setWindowStatus] = useState<WindowStatus | null>(null);

  async function load() {
    const res = await fetch("/api/reseller/withdrawals", { cache: "no-store" });
    const data = await res.json();
    if (res.ok) { setRequests(data.requests ?? []); setWindowStatus(data.withdrawalWindow ?? null); }
  }
  useEffect(() => { void load(); const timer = window.setInterval(() => void load(), 60_000); return () => window.clearInterval(timer); }, []);

  async function submit() {
    setBusy(true); setNote(null);
    try {
      const res = await fetch("/api/reseller/withdrawals", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amountCedis: Number(amountCedis), momoPhone, recipientName: recipientName || undefined }) });
      const data = await res.json();
      if (!res.ok) { setNote({ ok: false, text: data.error ?? "Withdrawal request failed" }); await load(); return; }
      setNote({ ok: true, text: "Request received and held as pending. It will not be paid until the admin reviews and approves it." });
      setAmountCedis(""); await load(); router.refresh();
    } catch { setNote({ ok: false, text: "Could not submit the request. Please try again." }); }
    finally { setBusy(false); }
  }

  const isOpen = windowStatus?.open === true;
  return <div className="grid gap-5 xl:grid-cols-[minmax(280px,360px)_1fr]">
    <section className="admin-card p-5 sm:p-6">
      <div className={`rounded-2xl border p-3 ${isOpen ? "border-emerald-400/25 bg-emerald-500/10" : "border-amber-400/25 bg-amber-500/10"}`}>
        <div className="flex items-center justify-between gap-3"><p className="text-sm font-bold text-white">{isOpen ? "Withdrawal requests open" : "Request window closed"}</p><span className={`chip ${isOpen ? "bg-emerald-400/10 text-emerald-200" : "bg-amber-400/10 text-amber-200"}`}>{windowStatus?.localTime ?? "--:--"} Ghana time</span></div>
        <p className="mt-1 text-xs leading-relaxed text-slate-300">Open daily from 12:00 AM to 4:00 AM (Africa/Accra). All requests stay pending until the admin approves them.</p>
      </div>
      <p className="mt-5 text-sm font-extrabold text-white">Request a withdrawal</p>
      <p className="mt-1 text-xs text-slate-400">Paid to your MoMo number. Minimum GHS 10.00.</p>
      <div className="mt-4 space-y-4">
        <label className="block"><span className="label">Amount (GHS)</span><input className="input" inputMode="decimal" type="number" min="10" step="0.01" value={amountCedis} onChange={(e) => setAmountCedis(e.target.value)} placeholder="e.g. 50" /><span className="mt-1 block text-xs text-brand-muted">Available profit: {formatGHC(availableMinor)}</span></label>
        <label className="block"><span className="label">MoMo number</span><input className="input" inputMode="tel" value={momoPhone} onChange={(e) => setMomoPhone(e.target.value)} placeholder="e.g. 024 123 4567" /><span className="mt-1 block text-xs text-brand-muted">Network is detected automatically.</span></label>
        <label className="block"><span className="label">Account name (optional)</span><input className="input" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} placeholder="Name registered on MoMo" /></label>
        <button onClick={() => void submit()} disabled={busy || !isOpen || !amountCedis || !momoPhone || Number(amountCedis) < 10} className="btn-gold w-full disabled:cursor-not-allowed disabled:opacity-50">{busy ? "Submitting…" : isOpen ? "Request withdrawal" : "Available 12:00 AM–4:00 AM"}</button>
        {note ? <p role="status" className={`text-xs font-semibold ${note.ok ? "text-emerald-300" : "text-red-300"}`}>{note.text}</p> : null}
      </div>
    </section>
    <section className="admin-card overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3"><div><h2 className="font-extrabold text-white">Your requests</h2><p className="text-xs text-slate-400">{requests.length} most recent</p></div><button className="btn-outline-dark btn-sm" onClick={() => void load()} disabled={busy}>Refresh</button></div>
      <div className="divide-y divide-white/10">{requests.map((r) => <div key={r.id} className="grid gap-2 px-4 py-3 sm:grid-cols-[1fr_auto] sm:items-center"><div><p className="text-sm font-bold text-white">{formatGHC(r.amountMinor)} <span className="font-normal text-slate-400">· {r.momoNetwork} · {r.recipientPhone}</span></p><p className="mt-1 text-xs text-slate-500">{new Date(r.createdAt).toLocaleString("en-GB")}{r.adminNote ? ` · ${r.adminNote}` : ""}</p></div><span className={`chip w-fit capitalize ${STATUS_STYLES[r.status] ?? "bg-white/10 text-slate-300"}`}>{r.status}{r.status === "pending" ? " · awaiting admin" : ""}</span></div>)}{!requests.length ? <p className="px-4 py-8 text-center text-sm text-slate-400">No withdrawal requests yet.</p> : null}</div>
    </section>
  </div>;
}
