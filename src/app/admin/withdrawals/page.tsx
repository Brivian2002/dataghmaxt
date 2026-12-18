import { db } from "@/lib/db";
import { StatCard } from "@/components/ui";
import { WithdrawalsAdminClient } from "@/components/withdrawals-admin";
import { formatGHS } from "@/lib/money";

export const metadata = { title: "Withdrawals" };

export default async function AdminWithdrawalsPage() {
  const grouped = await db.withdrawalRequest.groupBy({ by: ["status"], _sum: { amountMinor: true }, _count: { _all: true } });
  const by = (status: string) => grouped.find((g) => g.status === status);
  const pending = by("pending");
  const processing = by("processing");
  const review = by("review");
  const paid = by("paid");
  const manualQueue = [pending, by("approved"), by("queued")];
  const outstandingMinor = [...manualQueue, processing, review].reduce((total, item) => total + (item?._sum.amountMinor ?? 0), 0);
  const outstandingCount = [...manualQueue, processing, review].reduce((total, item) => total + (item?._count._all ?? 0), 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-brand-navy">Agent withdrawals</h1>
        <p className="mt-1 text-sm text-brand-muted">
          Send each queued payout manually, then mark it paid here. Requests reserve reseller earnings until they are paid or rejected.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Outstanding" value={formatGHS(outstandingMinor)} hint={`${outstandingCount} unsettled withdrawal(s)`} accent />
        <StatCard label="Manual payout queue" value={formatGHS(manualQueue.reduce((total, item) => total + (item?._sum.amountMinor ?? 0), 0))} hint={`${manualQueue.reduce((total, item) => total + (item?._count._all ?? 0), 0)} waiting for manual transfer`} />
        <StatCard label="Legacy provider review" value={formatGHS((processing?._sum.amountMinor ?? 0) + (review?._sum.amountMinor ?? 0))} hint={`${(processing?._count._all ?? 0) + (review?._count._all ?? 0)} older provider outcome(s) unresolved`} />
        <StatCard label="Paid" value={formatGHS(paid?._sum.amountMinor ?? 0)} hint={`${paid?._count._all ?? 0} completed`} />
      </div>
      <WithdrawalsAdminClient />
    </div>
  );
}
