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
}

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-amber-500/15 text-amber-300",
  approved: "bg-sky-500/15 text-sky-300",
  paid: "bg-emerald-500/15 text-emerald-300",
  rejected: "bg-red-500/15 text-red-300",
};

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

  useEffect(() => { void load(); }, []);

  async function submit() {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/reseller/withdrawals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountCedis: Number(amountCedis), momoPhone, recipientName: recipientName || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setNote({ ok: false, text: data.error ?? "Withdrawal request failed" });
        return;
      }
      setNote({ ok: true, text: "Request submitted - the admin pays it to your MoMo shortly. The amount is held until then." });
      setAmountCedis("");
      await load();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
      <div className="admin-card p-6">
        <p className="text-sm font-extrabold text-white">Request a withdrawal</p>
        <p className="mt-1 text-xs text-slate-400">Paid to your MoMo number. Minimum GHC 10 per request.</p>
        <div className="mt-4 space-y-4">
          <div>
            <p className="label">Amount (GHS)</p>
            <input className="input" inputMode="decimal" value={amountCedis} onChange={(e) => setAmountCedis(e.target.value)} placeholder="e.g. 50" />
            <p className="mt-1 text-xs text-brand-muted">Available: {formatGHC(availableMinor)}</p>
          </div>
          <div>
            <p className="label">MoMo number</p>
            <input className="input" inputMode="tel" value={momoPhone} onChange={(e) => setMomoPhone(e.target.value)} placeholder="e.g. 024 123 4567" />
            <p className="mt-1 text-xs text-brand-muted">The network (MTN / Telecel / AirtelTigo) is detected from the number.</p>
          </div>
          <div>
            <p className="label">Account name (optional)</p>
            <input className="input" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} placeholder="Name registered on the MoMo" />
          </div>
          <button
            onClick={submit}
            disabled={busy || !amountCedis || !momoPhone}
            className="btn-gold w-full"
          >
            {busy ? "Submitting…" : "Request withdrawal"}
          </button>
          {note ? <p className={`text-xs font-semibold ${note.ok ? "text-emerald-300" : "text-red-300"}`}>{note.text}</p> : null}
        </div>
      </div>

      <div className="admin-card overflow-x-auto p-0">
        <table className="w-full min-w-[640px]">
          <thead className="border-b border-white/10 bg-white/5">
            <tr>
              <th className="th">Date</th>
              <th className="th">Amount</th>
              <th className="th">MoMo</th>
              <th className="th">Status</th>
              <th className="th">Note</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {requests.map((r) => (
              <tr key={r.id} className="hover:bg-white/5">
                <td className="td text-xs">{new Date(r.createdAt).toLocaleString("en-GB")}</td>
                <td className="td font-bold text-brand-goldHover">{formatGHC(r.amountMinor)}</td>
                <td className="td text-xs">{r.momoNetwork} · {r.recipientPhone}</td>
                <td className="td"><span className={`chip ${STATUS_STYLES[r.status] ?? "bg-white/10 text-slate-300"}`}>{r.status}</span></td>
                <td className="td text-xs text-slate-400">{r.adminNote ?? r.payoutReference ?? "—"}</td>
              </tr>
            ))}
            {requests.length === 0 ? (
              <tr><td className="td text-slate-400" colSpan={5}>No withdrawal requests yet.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
