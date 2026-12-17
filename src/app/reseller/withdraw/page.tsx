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

  const [availableMinor, lifetime] = await Promise.all([
    resellerAvailableBalanceMinor(reseller.id),
    db.resellerEarningsLedger.aggregate({
      where: { resellerId: reseller.id, status: { in: ["available", "withdrawn"] } },
      _sum: { creditMinor: true, debitMinor: true },
    }),
  ]);
  const lifetimeMinor = (lifetime._sum.creditMinor ?? 0) - (lifetime._sum.debitMinor ?? 0);
  const withdrawnMinor = lifetime._sum.debitMinor ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-white">Withdraw earnings</h1>
        <p className="mt-1 text-sm text-slate-400">
          Every completed sale credits your balance instantly. Request a payout to your MoMo number whenever you like;
          approved payouts are marked paid with a reference you can verify.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Available now" value={formatGHS(availableMinor)} accent />
        <StatCard label="Lifetime earnings" value={formatGHS(lifetimeMinor)} hint="Commission on completed orders" />
        <StatCard label="Withdrawn" value={formatGHS(withdrawnMinor)} hint="Paid out to you" />
      </div>
      <WithdrawClient availableMinor={availableMinor} />
    </div>
  );
}
