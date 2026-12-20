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
      <div className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-2xl font-extrabold text-white">Withdraw earnings</h1><p className="mt-1 text-sm text-slate-400">Request a MoMo payout from your available balance.</p></div><div className="flex gap-2"><StatCard label="Withdrawn" value={`GH₵${(withdrawnMinor / 100).toFixed(2)}`} hint={`${completedPayouts._count} paid`} /><StatCard label="Pending" value={`GH₵${((pendingPayouts._sum.amountMinor ?? 0) / 100).toFixed(2)}`} hint={`${pendingPayouts._count} queued`} /></div></div>
      <WithdrawClient availableMinor={availableMinor} />
    </div>
  );
}
