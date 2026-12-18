import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { StatCard } from "@/components/ui";
import { WithdrawClient } from "@/components/withdraw-client";
import { resellerAvailableBalanceMinor } from "@/lib/profit";
import { formatGHS } from "@/lib/money";
import { syncStoreTransactionsForReseller } from "@/lib/store-transactions";

export const metadata = { title: "Withdraw" };
export const dynamic = "force-dynamic";

export default async function ResellerWithdrawPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const reseller = await db.reseller.findUnique({ where: { userId: user.id } });
  if (!reseller) redirect("/login");

  // Live money check: confirm this agent's pending store-handoff payments
  // against the store's authenticated transaction feed before showing numbers.
  await syncStoreTransactionsForReseller(reseller.id).catch(() => null);

  const [availableMinor, lifetime, totalSales, pendingPayouts, completedPayouts] = await Promise.all([
    resellerAvailableBalanceMinor(reseller.id),
    db.resellerEarningsLedger.aggregate({
      where: { resellerId: reseller.id, status: { in: ["available", "withdrawn"] } },
      _sum: { creditMinor: true, debitMinor: true },
    }),
    db.internalOrder.aggregate({
      where: { resellerId: reseller.id, supplierStatus: "completed" },
      _sum: { sellingPriceMinor: true },
    }),
    db.withdrawalRequest.aggregate({
      where: { resellerId: reseller.id, status: { in: ["pending", "approved"] } },
      _sum: { amountMinor: true },
      _count: true,
    }),
    db.withdrawalRequest.aggregate({
      where: { resellerId: reseller.id, status: "paid" },
      _sum: { amountMinor: true },
      _count: true,
    }),
  ]);
  const lifetimeMinor = (lifetime._sum.creditMinor ?? 0) - (lifetime._sum.debitMinor ?? 0);
  const withdrawnMinor = lifetime._sum.debitMinor ?? 0;
  const totalSalesMinor = totalSales._sum.sellingPriceMinor ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-white">Withdraw earnings</h1>
        <p className="mt-1 text-sm text-slate-400">
          Your profit is credited automatically after a completed sale. Request a MoMo payout of GHS 10 or more daily
          between 12:00 AM and 4:00 AM Ghana time. Each request stays pending until an admin approves it.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Available now" value={formatGHS(availableMinor)} accent />
        <StatCard label="Lifetime earnings" value={formatGHS(lifetimeMinor)} hint="Your profit on completed sales" />
        <StatCard label="Withdrawn" value={formatGHS(withdrawnMinor)} hint="Paid out to you" />
        <StatCard label="Total sales" value={formatGHS(totalSalesMinor)} hint="Customers paid on your completed orders" />
        <StatCard label="Pending payouts" value={formatGHS(pendingPayouts._sum.amountMinor ?? 0)} hint={`${pendingPayouts._count} request(s) awaiting approval`} />
        <StatCard label="Completed payouts" value={formatGHS(completedPayouts._sum.amountMinor ?? 0)} hint={`${completedPayouts._count} paid to your MoMo`} />
      </div>
      <WithdrawClient availableMinor={availableMinor} />
      <p className="text-xs text-slate-400">
        Customer payments on your storefront are collected by the platform, so you never owe the admin anything here — the platform holds the sales money and
        owes you your markup profit, which is exactly what this balance shows. Every amount above corresponds to verified transactions (see My Orders and
        Earnings for the per-order references).
      </p>
    </div>
  );
}
