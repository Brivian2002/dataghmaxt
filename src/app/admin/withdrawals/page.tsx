import { db } from "@/lib/db";
import { StatCard } from "@/components/ui";
import { WithdrawalsAdminClient } from "@/components/withdrawals-admin";
import { formatGHS } from "@/lib/money";

export const metadata = { title: "Withdrawals" };

export default async function AdminWithdrawalsPage() {
  const grouped = await db.withdrawalRequest.groupBy({ by: ["status"], _sum: { amountMinor: true }, _count: { _all: true } });
  const by = (status: string) => grouped.find((g) => g.status === status);
  const pending = by("pending");
  const approved = by("approved");
  const queued = by("queued");
  const processing = by("processing");
  const review = by("review");
  const paid = by("paid");
  const outstandingMinor = [pending, approved, queued, processing, review].reduce((total, item) => total + (item?._sum.amountMinor ?? 0), 0);
  const outstandingCount = [pending, approved, queued, processing, review].reduce((total, item) => total + (item?._count._all ?? 0), 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-brand-navy">Agent withdrawals</h1>
        <p className="mt-1 text-sm text-brand-muted">
          Approve payout requests from your agents. Profit sharing already credited their earnings per sale - this queue
          is where the money actually leaves to their MoMo.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        <StatCard label="Outstanding" value={formatGHS(outstandingMinor)} hint={`${outstandingCount} unsettled withdrawal(s)`} accent />
        <StatCard label="Pending" value={formatGHS(pending?._sum.amountMinor ?? 0)} hint={`${pending?._count._all ?? 0} awaiting review`} />
        <StatCard label="Approved" value={formatGHS(approved?._sum.amountMinor ?? 0)} hint={`${approved?._count._all ?? 0} to pay`} />
        <StatCard label="Queued Auto-pay" value={formatGHS(queued?._sum.amountMinor ?? 0)} hint={`${queued?._count._all ?? 0} waiting for 00:00–03:00`} />
        <StatCard label="Processing / review" value={formatGHS((processing?._sum.amountMinor ?? 0) + (review?._sum.amountMinor ?? 0))} hint={`${(processing?._count._all ?? 0) + (review?._count._all ?? 0)} provider outcome(s) unresolved`} />
        <StatCard label="Paid" value={formatGHS(paid?._sum.amountMinor ?? 0)} hint={`${paid?._count._all ?? 0} completed`} />
      </div>
      <WithdrawalsAdminClient />
    </div>
  );
}
