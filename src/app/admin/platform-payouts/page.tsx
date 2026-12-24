import Link from "next/link";
import { PlatformPayoutsAdmin } from "@/components/platform-payouts-admin";

export const metadata = { title: "Payouts" };

export default function AdminPlatformPayoutsPage() {
  return (
    <div className="space-y-4">
      <header className="relative overflow-hidden rounded-2xl border border-brand-gold/25 bg-gradient-to-br from-[#10223a] via-[#173653] to-[#101f33] p-4 shadow-card sm:p-6">
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-brand-goldLight">Finance · controlled operations</p>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-white sm:text-3xl">Payout control</h1>
            <p className="mt-1.5 text-sm text-slate-300">Create manual records, review open requests and reconcile transfers with a clear audit trail.</p>
          </div>
          <Link href="/admin/audit" className="btn-outline-dark btn-sm">Open audit activity <span aria-hidden="true">↗</span></Link>
        </div>
        <div className="relative mt-4 flex flex-wrap gap-2 text-[10px] font-semibold text-slate-300">
          <span className="rounded-full border border-white/10 bg-black/10 px-2.5 py-1">Manual-first controls</span>
          <span className="rounded-full border border-white/10 bg-black/10 px-2.5 py-1">Real transfers require confirmation</span>
          <span className="rounded-full border border-white/10 bg-black/10 px-2.5 py-1">Unclear outcomes require reconciliation</span>
        </div>
      </header>
      <PlatformPayoutsAdmin />
    </div>
  );
}
