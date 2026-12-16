import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { StatCard, Badge } from "@/components/ui";
import { formatGHS } from "@/lib/money";
import { resellerAvailableBalanceMinor } from "@/lib/profit";

export const metadata = { title: "Earnings" };

export default async function ResellerEarningsPage() {
  const user = await getSessionUser();
  if (!user) return null;
  const reseller = await db.reseller.findUnique({ where: { userId: user?.id ?? "" } });
  if (!reseller) return null;

  const entries = await db.resellerEarningsLedger.findMany({
    where: { resellerId: reseller.id },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const totals = await db.resellerEarningsLedger.aggregate({ where: { resellerId: reseller.id }, _sum: { creditMinor: true, debitMinor: true } });
  const total = totals._sum.creditMinor ?? 0;
  const available = await resellerAvailableBalanceMinor(reseller.id);
  const pending = entries.filter((e) => e.status === "pending").reduce((a, e) => a + e.creditMinor, 0);

  return (
    <div className="space-y-8">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Total earned" value={formatGHS(total)} accent />
        <StatCard label="Available" value={formatGHS(available)} hint="From completed orders" />
        <StatCard label="Pending" value={formatGHS(pending)} hint="Awaiting delivery confirmation" />
      </div>

      <div className="admin-card overflow-x-auto">
        <table className="w-full min-w-[560px]">
          <thead className="border-b border-white/10 bg-white/5">
            <tr>
              <th className="th">Date</th>
              <th className="th">Credit</th>
              <th className="th">Status</th>
              <th className="th">Reference</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {entries.map((e) => (
              <tr key={e.id} className="hover:bg-white/5">
                <td className="td text-xs">{new Date(e.createdAt).toLocaleString("en-GB")}</td>
                <td className="td font-bold text-brand-goldHover">{formatGHS(e.creditMinor)}</td>
                <td className="td"><Badge tone={e.status === "available" ? "success" : "warn"}>{e.status}</Badge></td>
                <td className="td text-xs">{e.reference ?? "—"}</td>
              </tr>
            ))}
            {entries.length === 0 ? (
              <tr><td className="td text-slate-400" colSpan={4}>No earnings recorded yet — they appear when your customers' orders complete.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-slate-400">
        Storefront profit is calculated from the difference between your published price and the base catalogue price; base-priced referrals use the configured {(reseller.commissionBp / 100).toFixed(1)}% commission.
      </p>
    </div>
  );
}
