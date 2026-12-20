"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { formatGHS } from "@/lib/money";

type Detail = {
  reseller: { id: string; username: string; storeName: string | null; email: string; status: string; parent: string | null; availableMinor: number; realizedMinor: number; lifetimeOrderCount: number; verifiedOrderCount: number; completedVerifiedOrderCount: number; verifiedSalesMinor: number };
  orders: Array<{ id: string; reference: string; sku: string; network: string; capacityGb: number; sellingPriceMinor: number; paymentStatus: string; supplierStatus: string; customerName: string | null; customerPhone: string; resellerProfitMinor: number | null; createdAt: string }>;
  earnings: Array<{ id: string; reference: string | null; creditMinor: number; debitMinor: number; status: string; createdAt: string }>;
  withdrawals: Array<{ id: string; amountMinor: number; method: string; network: string; recipientPhone: string; status: string; adminNote: string | null; payoutReference: string | null; createdAt: string; reviewedAt: string | null }>;
};

export default function AdminResellerDetailPage() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    let alive = true;
    fetch(`/api/admin/resellers/${encodeURIComponent(params.id)}`, { cache: "no-store" })
      .then(async (response) => { const json = await response.json(); if (!response.ok) throw new Error(json.error ?? "Could not load reseller"); return json; })
      .then((json) => { if (alive) setData(json); })
      .catch((e) => { if (alive) setError(e instanceof Error ? e.message : "Could not load reseller"); })
      .finally(() => { if (alive) setBusy(false); });
    return () => { alive = false; };
  }, [params.id]);

  if (busy) return <div className="admin-card p-6 text-sm text-slate-300">Loading reseller history…</div>;
  if (!data) return <div className="space-y-4"><Link href="/admin/resellers" className="btn-outline-dark btn-sm">Back to resellers</Link><div className="admin-card p-5 text-red-300">{error || "Reseller not found"}</div></div>;
  const { reseller, orders, earnings, withdrawals } = data;
  const profitLabel = (order: Detail["orders"][number]) => order.resellerProfitMinor == null
    ? order.paymentStatus === "payment_verified" && order.supplierStatus !== "completed" ? "Pending delivery" : "—"
    : formatGHS(order.resellerProfitMinor);
  return <div className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><Link href="/admin/resellers" className="text-sm text-brand-goldLight hover:underline">← All resellers</Link><h1 className="mt-2 text-2xl font-extrabold text-white">{reseller.storeName ?? `@${reseller.username}`}</h1><p className="text-sm text-slate-400">{reseller.email} · {reseller.status}{reseller.parent ? ` · Parent: ${reseller.parent}` : ""}</p></div>
      <Link href="/admin/withdrawals" className="btn-gold btn-sm">Review withdrawals</Link>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <div className="admin-card p-4"><p className="text-xs uppercase text-slate-400">Available balance</p><p className="mt-1 text-2xl font-bold text-emerald-300">{formatGHS(reseller.availableMinor)}</p></div>
      <div className="admin-card p-4"><p className="text-xs uppercase text-slate-400">Net ledger earnings</p><p className="mt-1 text-2xl font-bold text-white">{formatGHS(reseller.realizedMinor)}</p></div>
      <div className="admin-card p-4"><p className="text-xs uppercase text-slate-400">Verified performance</p><p className="mt-1 text-lg font-bold text-white">{reseller.verifiedOrderCount} verified · {reseller.completedVerifiedOrderCount} delivered</p><p className="mt-1 text-xs text-slate-400">{formatGHS(reseller.verifiedSalesMinor)} verified sales · {reseller.lifetimeOrderCount} lifetime orders</p></div>
    </div>
    <section className="admin-card overflow-hidden p-0"><div className="border-b border-white/10 p-4"><h2 className="font-bold text-white">Order history</h2><p className="text-xs text-slate-400">Up to 500 most recent records shown. Verified reseller profit becomes available after supplier delivery is completed; verified orders still processing show “Pending delivery”.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[980px] text-sm"><thead><tr className="bg-white/5 text-left text-xs text-slate-400"><th className="p-3">Reference</th><th className="p-3">Bundle</th><th className="p-3">Customer name</th><th className="p-3">Recorded phone</th><th className="p-3">Sale</th><th className="p-3">Reseller profit</th><th className="p-3">Payment</th><th className="p-3">Fulfilment</th><th className="p-3">Date</th></tr></thead><tbody className="divide-y divide-white/10">{orders.map((o) => <tr key={o.id}><td className="p-3"><Link className="font-mono text-brand-goldLight hover:underline" href={`/orders/${o.reference}`}>{o.reference}</Link></td><td className="p-3">{o.network} {o.capacityGb}GB</td><td className="p-3">{o.customerName || "Not recorded"}</td><td className="p-3">{o.customerPhone}</td><td className="p-3">{formatGHS(o.sellingPriceMinor)}</td><td className="p-3 font-semibold">{profitLabel(o)}</td><td className="p-3">{o.paymentStatus.replace(/_/g, " ")}</td><td className="p-3">{o.supplierStatus.replace(/_/g, " ")}</td><td className="p-3 text-xs text-slate-400">{new Date(o.createdAt).toLocaleString("en-GB")}</td></tr>)}{!orders.length && <tr><td className="p-4 text-slate-400" colSpan={9}>No orders recorded.</td></tr>}</tbody></table></div></section>
    <div className="grid gap-5 xl:grid-cols-2">
      <section className="admin-card overflow-hidden p-0"><div className="border-b border-white/10 p-4"><h2 className="font-bold text-white">Profit ledger</h2></div><div className="max-h-[420px] overflow-auto"><table className="w-full min-w-[480px] text-sm"><thead className="sticky top-0 bg-slate-900 text-left text-xs text-slate-400"><tr><th className="p-3">Reference</th><th className="p-3">Credit</th><th className="p-3">Debit</th><th className="p-3">Status</th><th className="p-3">Date</th></tr></thead><tbody className="divide-y divide-white/10">{earnings.map((e) => <tr key={e.id}><td className="p-3 font-mono text-xs">{e.reference ?? "—"}</td><td className="p-3 text-emerald-300">{formatGHS(e.creditMinor)}</td><td className="p-3">{formatGHS(e.debitMinor)}</td><td className="p-3">{e.status}</td><td className="p-3 text-xs text-slate-400">{new Date(e.createdAt).toLocaleDateString("en-GB")}</td></tr>)}{!earnings.length && <tr><td className="p-4 text-slate-400" colSpan={5}>No earnings ledger entries.</td></tr>}</tbody></table></div></section>
      <section className="admin-card overflow-hidden p-0"><div className="border-b border-white/10 p-4"><h2 className="font-bold text-white">Withdrawal history</h2><p className="text-xs text-slate-400">Requests remain queued until manually paid and approved.</p></div><div className="max-h-[420px] overflow-auto"><table className="w-full min-w-[540px] text-sm"><thead className="sticky top-0 bg-slate-900 text-left text-xs text-slate-400"><tr><th className="p-3">Amount</th><th className="p-3">Method / network</th><th className="p-3">Recipient</th><th className="p-3">Status</th><th className="p-3">Date</th></tr></thead><tbody className="divide-y divide-white/10">{withdrawals.map((w) => <tr key={w.id}><td className="p-3 font-semibold">{formatGHS(w.amountMinor)}</td><td className="p-3">{w.method} · {w.network}</td><td className="p-3">{w.recipientPhone}</td><td className="p-3">{w.status}</td><td className="p-3 text-xs text-slate-400">{new Date(w.createdAt).toLocaleDateString("en-GB")}</td></tr>)}{!withdrawals.length && <tr><td className="p-4 text-slate-400" colSpan={5}>No withdrawal requests.</td></tr>}</tbody></table></div></section>
    </div>
  </div>;
}
