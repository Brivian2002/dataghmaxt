import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { StatCard } from "@/components/ui";
import { WithdrawClient } from "@/components/withdraw-client";
import { resellerAvailableBalanceMinor } from "@/lib/profit";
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

  const [availableMinor, pendingPayouts, completedPayouts] = await Promise.all([
    resellerAvailableBalanceMinor(reseller.id),
    db.withdrawalRequest.aggregate({
      where: { resellerId: reseller.id, status: { in: ["pending", "approved", "queued", "processing", "review"] } },
      _sum: { amountMinor: true },
      _count: true,
    }),
    db.withdrawalRequest.aggregate({
      where: { resellerId: reseller.id, status: "paid" },
      _sum: { amountMinor: true },
      _count: true,
    }),
  ]);
  const withdrawnMinor = completedPayouts._sum.amountMinor ?? 0;

  return (
    <div className="space-y-6">
      <header className="space-y-4 xl:flex xl:items-end xl:justify-between xl:gap-5 xl:space-y-0"><div><p className="section-eyebrow">Payouts</p><h1 className="admin-head mt-1">Withdraw earnings</h1><p className="admin-sub mt-1">Request a MoMo payout from your available balance.</p></div><div className="grid grid-cols-2 gap-2 sm:max-w-xl xl:w-[min(100%,30rem)]"><StatCard label="Withdrawn" value={`GH₵${(withdrawnMinor / 100).toFixed(2)}`} hint={`${completedPayouts._count} paid`} /><StatCard label="Pending" value={`GH₵${((pendingPayouts._sum.amountMinor ?? 0) / 100).toFixed(2)}`} hint={`${pendingPayouts._count} queued`} /></div></header>
      <WithdrawClient availableMinor={availableMinor} />
    </div>
  );
}
