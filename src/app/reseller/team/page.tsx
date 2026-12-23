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
  const [copied, setCopied] = useState(false);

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
      <header><p className="section-eyebrow">Team growth</p><h1 className="admin-head mt-1">My Agents</h1><p className="admin-sub mt-1">Invite sub-agents and track their sales and your override earnings.</p></header>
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

      <div className="admin-card overflow-hidden">
        <div className="border-b border-white/10 bg-gradient-to-r from-brand-navy to-[#173a61] p-6">
          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-brand-goldLight">Grow your network</p>
          <h2 className="mt-2 text-xl font-extrabold text-white">Recruit sub-agents</h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-blue-100">Every reseller who registers through your unique link is attached to your team. You earn your configured override on their completed sales.</p>
        </div>
        <div className="p-6">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Your recruitment link</p>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <code className="min-w-0 flex-1 overflow-x-auto rounded-xl border border-white/10 bg-black/20 px-3 py-3 text-xs font-semibold text-brand-goldLight">{invite || "Loading your link…"}</code>
            <button
              onClick={() => { void navigator.clipboard.writeText(invite).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1800); }); }}
              disabled={!invite}
              className="btn-gold btn-sm shrink-0"
            >
              {copied ? "Copied" : "Copy link"}
            </button>
          </div>
          <p className="mt-2 text-xs text-slate-500">Format: dataghmart.vercel.app/register?type=reseller&amp;ref=your-code</p>
        </div>
      </div>

      <section className="admin-card overflow-hidden" aria-label="Sub-agent list">
        <div className="divide-y divide-white/10 lg:hidden">
          {subs.map((s) => <article key={s.id} className="min-w-0 space-y-3 p-4">
            <div className="flex min-w-0 flex-col items-start gap-2 sm:flex-row sm:justify-between"><div className="min-w-0"><p className="break-words font-extrabold text-white">{s.storeName}</p><p className="mt-0.5 text-xs text-slate-400">/{s.username}</p><p className="mt-1 break-all text-xs text-slate-500">{s.email}</p></div><span className={`chip shrink-0 ${STATUS_STYLES[s.status] ?? "bg-white/10 text-slate-300"}`}>{s.status}</span></div>
            <div className="grid grid-cols-2 gap-3 border-t border-white/10 pt-3">
              <div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Agent code</p><p className="mt-1 break-all font-mono text-xs font-semibold text-slate-200">{s.code}</p></div>
              <div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Sales</p><p className="mt-1 text-xs font-semibold text-white">{s.orders} orders · {formatGHC(s.salesMinor)}</p></div>
            </div>
            <div className="flex items-center justify-between rounded-xl bg-white/[0.035] px-3 py-2"><span className="text-xs text-slate-400">Your override</span><span className="text-sm font-extrabold text-brand-goldLight">{formatGHC(s.overrideEarnedMinor)}</span></div>
          </article>)}
          {subs.length === 0 && !busy ? <p className="p-5 text-sm text-slate-400">No sub-agents yet — share your invite link to build your team.</p> : null}
          {busy && subs.length === 0 ? <p className="p-5 text-sm text-slate-400">Loading your agents…</p> : null}
        </div>
        <div className="hidden overflow-x-auto lg:block">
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
      </section>
    </div>
  );
}
