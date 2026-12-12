export const dynamic = "force-dynamic";

import { db } from "@/lib/db";
import { HealthPill, StatCard } from "@/components/ui";
import { formatGHS } from "@/lib/money";

export const metadata = { title: "Supplier Wallets" };

export default async function AdminWalletsPage() {
  const suppliers = await db.supplier.findMany({ orderBy: { createdAt: "asc" } });

  return (
    <div className="space-y-8">
      <div className="card border-l-4 border-l-brand-gold p-4 text-sm text-brand-muted">
        <span className="font-bold text-brand-navy">Critical wallet rule:</span> deposit balances are never summed across
        stores for routing eligibility — an order must be payable from the selected store's OWN deposit balance (section 2.3).
      </div>

      {suppliers.length === 0 ? <p className="text-sm text-brand-muted">No suppliers configured.</p> : null}

      {suppliers.map(async (s) => {
        const snapshots = await db.walletSnapshot.findMany({ where: { supplierId: s.id }, orderBy: { capturedAt: "desc" }, take: 10 });
        const latest = snapshots[0];
        return (
          <section key={s.id}>
            <div className="mb-3 flex items-center gap-3">
              <h2 className="text-lg font-extrabold text-brand-navy">{s.displayName}</h2>
              <span className="chip bg-brand-navy/10 text-brand-muted">{s.storeType}</span>
              <HealthPill status={s.healthStatus} />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <StatCard label="Deposit balance" value={formatGHS(latest?.depositMinor ?? 0)} hint="Covers supplier base cost per order" accent />
              <StatCard label="Earnings available" value={formatGHS(latest?.earningsAvailableMinor ?? 0)} hint="Withdrawable — never treated as supplier deposit" />
              <StatCard label="Earnings pending" value={formatGHS(latest?.earningsPendingMinor ?? 0)} hint="Not included in spendable funds" />
            </div>
            <div className="card mt-4 overflow-x-auto">
              <table className="w-full min-w-[560px]">
                <thead className="border-b border-brand-line bg-brand-cloud">
                  <tr>
                    <th className="th">Captured</th>
                    <th className="th">Deposit</th>
                    <th className="th">Earnings available</th>
                    <th className="th">Earnings pending</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-brand-line/70">
                  {snapshots.map((w) => (
                    <tr key={w.id} className="hover:bg-brand-cloud/60">
                      <td className="td text-xs">{new Date(w.capturedAt).toLocaleString("en-GB")}</td>
                      <td className="td font-semibold">{formatGHS(w.depositMinor)}</td>
                      <td className="td">{formatGHS(w.earningsAvailableMinor)}</td>
                      <td className="td">{formatGHS(w.earningsPendingMinor)}</td>
                    </tr>
                  ))}
                  {snapshots.length === 0 ? (
                    <tr><td className="td text-brand-muted" colSpan={4}>No snapshots yet — run “Test connection” on the supplier page or wait for the cron job.</td></tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}
