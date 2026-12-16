"use client";

import { useEffect, useState } from "react";
import { formatGHC } from "@/lib/money";

interface SubAgent {
  id: string;
  storeName: string;
  username: string;
  code: string;
  status: string;
  email: string;
  commissionBp: number;
  orders: number;
  salesMinor: number;
  overrideEarnedMinor: number;
  createdAt: string;
}

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-amber-500/15 text-amber-300",
  active: "bg-emerald-500/15 text-emerald-300",
  suspended: "bg-red-500/15 text-red-300",
};

/** Company system: agents recruit their own sub-agents and earn an override. */
export default function ResellerTeamPage() {
  const [subs, setSubs] = useState<SubAgent[]>([]);
  const [invite, setInvite] = useState("");
  const [overrideBp, setOverrideBp] = useState(1000);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);

  async function load() {
    setBusy(true);
    try {
      const res = await fetch("/api/reseller/team", { cache: "no-store" });
      const data = await res.json();
      if (res.ok) {
        setSubs(data.subAgents ?? []);
        setInvite(data.inviteLink ?? "");
        setOverrideBp(data.subAgentOverrideBp ?? 1000);
        setTotal(data.totalOverrideMinor ?? 0);
      }
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void load(); }, []);

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="admin-card p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-brand-fog">Sub-agents</p>
          <p className="mt-2 text-2xl font-extrabold text-white">{subs.length}</p>
        </div>
        <div className="admin-card p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-brand-fog">Your override share</p>
          <p className="mt-2 text-2xl font-extrabold text-white">{(overrideBp / 100).toFixed(1)}%</p>
          <p className="mt-1 text-xs text-slate-400">of each sub-agent&apos;s commission, set by the admin</p>
        </div>
        <div className="admin-card p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-brand-fog">Override earned</p>
          <p className="mt-2 text-2xl font-extrabold text-brand-goldHover">{formatGHC(total)}</p>
        </div>
      </div>

      <div className="admin-card p-6">
        <p className="text-sm font-extrabold text-white">Recruit sub-agents</p>
        <p className="mt-1 text-xs text-slate-400">
          Share this link: anyone who registers as a reseller through it joins YOUR team - you earn your override share
          on every sale their store completes.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <code className="rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold text-slate-200">{invite}</code>
          <button
            onClick={() => { void navigator.clipboard.writeText(invite); }}
            className="btn-outline btn-sm"
          >
            Copy link
          </button>
        </div>
      </div>

      <div className="admin-card overflow-x-auto p-0">
        <table className="w-full min-w-[720px]">
          <thead className="border-b border-white/10 bg-white/5">
            <tr>
              <th className="th">Store</th>
              <th className="th">Code</th>
              <th className="th">Status</th>
              <th className="th">Sales</th>
              <th className="th">Your override</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {subs.map((s) => (
              <tr key={s.id} className="hover:bg-white/5">
                <td className="td">
                  <p className="font-bold text-white">{s.storeName}</p>
                  <p className="text-xs text-slate-400">/{s.username}</p>
                </td>
                <td className="td font-mono text-xs">{s.code}</td>
                <td className="td"><span className={`chip ${STATUS_STYLES[s.status] ?? "bg-white/10 text-slate-300"}`}>{s.status}</span></td>
                <td className="td">{s.orders} orders · {formatGHC(s.salesMinor)}</td>
                <td className="td font-bold text-brand-goldHover">{formatGHC(s.overrideEarnedMinor)}</td>
              </tr>
            ))}
            {subs.length === 0 && !busy ? (
              <tr><td className="td text-slate-400" colSpan={5}>No sub-agents yet - share your invite link to build your team.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
