import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { developerKeyPool } from "@/lib/env";
import { createWithdrawal } from "@/lib/datamart";
import { DATAMART_WITHDRAWAL_WINDOW_LABEL, isDataMartWithdrawalWindowOpen } from "@/lib/datamart-withdrawal-window";

export const WITHDRAWAL_WINDOW_LABEL = DATAMART_WITHDRAWAL_WINDOW_LABEL;
const MAX_PER_RUN = 10;

/**
 * A worker that died after sending but before saving the provider response must
 * never be retried blindly. Once the bounded Vercel invocation could no longer
 * be active, move any reference-less processing row to review and hold funds.
 */
async function moveStaleSubmissionsToReview() {
  const cutoff = new Date(Date.now() - 15 * 60 * 1000);
  const stale = await db.withdrawalRequest.findMany({
    where: {
      status: "processing",
      payoutReference: null,
      OR: [{ reviewedAt: { lt: cutoff } }, { reviewedAt: null, createdAt: { lt: cutoff } }],
    },
    orderBy: { createdAt: "asc" },
    take: 100,
  });
  let moved = 0;
  for (const request of stale) {
    const reviewedAt = new Date();
    const changed = await db.withdrawalRequest.updateMany({
      where: { id: request.id, status: "processing", payoutReference: null, reviewedAt: request.reviewedAt },
      data: {
        status: "review",
        adminNote: "Submission timed out without a DataMart reference. Confirm with DataMart before marking paid or releasing funds; it will not be retried automatically.",
        reviewedAt,
      },
    });
    if (changed.count !== 1) continue;
    moved += 1;
    await writeAudit({
      actorId: null,
      action: "withdrawal.stale_submission_review",
      entityType: "withdrawal_request",
      entityId: request.id,
      newValue: { status: "review", reason: "stale_processing_without_provider_reference" },
    });
  }
  return moved;
}

export async function dispatchQueuedDataMartWithdrawals(limit = MAX_PER_RUN) {
  if (!isDataMartWithdrawalWindowOpen()) {
    return { attempted: 0, paid: 0, processing: 0, needsReview: 0, notSent: 0, staleReviewed: 0, skipped: "outside_window" as const };
  }

  const staleReviewed = await moveStaleSubmissionsToReview();

  // Leave queued requests untouched until both credentials are present.
  if (!process.env.DATAMART_WITHDRAWAL_SIGNING_SECRET || developerKeyPool().length === 0) {
    return { attempted: 0, paid: 0, processing: 0, needsReview: 0, notSent: 0, staleReviewed, skipped: "withdrawal_credentials_missing" as const };
  }

  const batchLimit = Number.isFinite(limit) ? Math.max(1, Math.min(MAX_PER_RUN, Math.floor(limit))) : MAX_PER_RUN;
  const queue = await db.withdrawalRequest.findMany({
    where: { status: "queued", payoutReference: null },
    orderBy: [{ reviewedAt: "asc" }, { createdAt: "asc" }],
    take: batchLimit,
  });

  let attempted = 0;
  let paid = 0;
  let processing = 0;
  let needsReview = 0;
  let notSent = 0;

  for (const request of queue) {
    if (!isDataMartWithdrawalWindowOpen()) break;

    // Claim before making the external request. Duplicate schedule deliveries
    // or overlapping invocations cannot submit the same payout concurrently.
    const claimAt = new Date();
    const claim = await db.withdrawalRequest.updateMany({
      where: { id: request.id, status: "queued", payoutReference: null, reviewedAt: request.reviewedAt },
      data: {
        status: "processing",
        adminNote: "Queued DataMart payout claimed; the provider request is being submitted",
        reviewedAt: claimAt,
      },
    });
    if (claim.count !== 1) continue;

    // The database claim can take long enough to cross the closing boundary.
    // If so, no provider call has happened and the payout can safely stay queued.
    if (!isDataMartWithdrawalWindowOpen()) {
      await db.withdrawalRequest.updateMany({
        where: { id: request.id, status: "processing", payoutReference: null, reviewedAt: claimAt },
        data: { status: "queued", adminNote: `Still queued for the ${WITHDRAWAL_WINDOW_LABEL} DataMart payout window`, reviewedAt: new Date() },
      });
      break;
    }

    attempted += 1;
    const result = await createWithdrawal({
      amount: request.amountMinor / 100,
      phoneNumber: request.recipientPhone,
      network: request.momoNetwork,
      recipientName: request.recipientName ?? undefined,
      // The same stable reference is also the provider idempotency key.
      clientRef: request.id,
    }).catch(() => null);

    if (!result || !result.ok) {
      const code = result?.code ?? "network_error";
      const statusCode = result?.httpStatus ?? null;
      const windowClosed = code === "withdrawal_window_closed";
      const definitelyNotSent = ["withdrawal_not_configured", "dev_api_not_configured", "withdrawal_window_closed"].includes(code)
        || [400, 401, 403, 404, 422].includes(statusCode ?? 0);
      const nextStatus = windowClosed ? "queued" : definitelyNotSent ? "approved" : "review";
      const detail = windowClosed
        ? `No provider request was sent; the payout remains queued for the ${WITHDRAWAL_WINDOW_LABEL} window`
        : definitelyNotSent
          ? result?.message ?? "DataMart rejected the payout before accepting it; it remains approved for admin review"
          : "DataMart's response was ambiguous. Do not retry or release funds until the provider confirms whether it paid.";
      const changed = await db.withdrawalRequest.updateMany({
        where: { id: request.id, status: "processing", payoutReference: null, reviewedAt: claimAt },
        data: { status: nextStatus, adminNote: detail, reviewedAt: new Date() },
      });
      if (changed.count !== 1) continue;
      await writeAudit({
        actorId: null,
        action: definitelyNotSent ? "withdrawal.autopay_not_sent" : "withdrawal.autopay_ambiguous",
        entityType: "withdrawal_request",
        entityId: request.id,
        newValue: { code, httpStatus: statusCode, status: nextStatus, queuedBy: request.reviewedBy },
      });
      if (definitelyNotSent) notSent += 1;
      else needsReview += 1;
      continue;
    }

    const raw = (result.data ?? {}) as Record<string, unknown>;
    const data = raw.withdrawal && typeof raw.withdrawal === "object"
      ? raw.withdrawal as Record<string, unknown>
      : raw;
    const payoutReference = [data.reference, data.withdrawalReference, data.withdrawal_reference, data.transactionReference]
      .find((value) => typeof value === "string" && value.trim());
    const reference = typeof payoutReference === "string" ? payoutReference.trim().slice(0, 180) : null;
    const providerStatus = String(data.status ?? "processing").toLowerCase();
    const isPaid = ["completed", "paid", "success", "successful"].includes(providerStatus);
    const isFailed = ["failed", "rejected", "cancelled", "canceled"].includes(providerStatus);
    const nextStatus = isPaid ? "paid" : isFailed ? "rejected" : reference ? "processing" : "review";
    const detail = nextStatus === "review"
      ? "DataMart returned no payout reference. Confirm with the provider before retrying or releasing funds."
      : `DataMart payout ${providerStatus}${reference ? ` (${reference})` : ""}`;

    const finalized = await db.$transaction(async (tx) => {
      const reviewedAt = new Date();
      const changed = await tx.withdrawalRequest.updateMany({
        where: { id: request.id, status: "processing", payoutReference: null, reviewedAt: claimAt },
        data: { status: nextStatus, payoutReference: reference, adminNote: detail, reviewedAt },
      });
      if (changed.count !== 1) return false;
      if (nextStatus === "rejected") {
        await tx.resellerEarningsLedger.deleteMany({
          where: { resellerId: request.resellerId, reference: `withdrawal:${request.id}` },
        });
      } else if (nextStatus === "paid") {
        const debitReference = `withdrawal:${request.id}`;
        const debit = await tx.resellerEarningsLedger.findFirst({
          where: { resellerId: request.resellerId, reference: debitReference },
        });
        if (!debit) {
          await tx.resellerEarningsLedger.create({
            data: {
              resellerId: request.resellerId,
              creditMinor: 0,
              debitMinor: request.amountMinor,
              status: "withdrawn",
              reference: debitReference,
            },
          });
        } else if (debit.status !== "withdrawn") {
          await tx.resellerEarningsLedger.update({ where: { id: debit.id }, data: { status: "withdrawn" } });
        }
      }
      return true;
    });
    if (!finalized) {
      await writeAudit({
        actorId: null,
        action: "withdrawal.autopay_result_race",
        entityType: "withdrawal_request",
        entityId: request.id,
        newValue: { payoutReference: reference, providerStatus, status: nextStatus },
      });
      needsReview += 1;
      continue;
    }

    await writeAudit({
      actorId: null,
      action: "withdrawal.autopay_dispatched",
      entityType: "withdrawal_request",
      entityId: request.id,
      newValue: {
        payoutReference: reference,
        providerStatus,
        status: nextStatus,
        queuedBy: request.reviewedBy,
      },
    });
    if (nextStatus === "paid") paid += 1;
    else if (nextStatus === "processing") processing += 1;
    else needsReview += 1;
  }

  return { attempted, paid, processing, needsReview, notSent, staleReviewed, skipped: null };
}
