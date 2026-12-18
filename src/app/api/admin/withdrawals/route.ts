import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { writeAudit } from "@/lib/audit";

/**
 * GET|PATCH /api/admin/withdrawals
 * Payouts require admin approval. DataMart Auto-pay is idempotent per request;
 * in-flight or ambiguous payouts are held for provider reconciliation rather
 * than being retried or released as if no transfer happened.
 */
export const GET = withAuth(async () => {
  const [requests, summary] = await Promise.all([
    db.withdrawalRequest.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        reseller: { select: { storeName: true, username: true, code: true, user: { select: { email: true } } } },
      },
    }),
    db.withdrawalRequest.groupBy({ by: ["status"], _sum: { amountMinor: true }, _count: { _all: true } }),
  ]);
  return ok({
    requests,
    summary: summary.map((s) => ({ status: s.status, count: s._count._all, amountMinor: s._sum.amountMinor ?? 0 })),
  });
}, ["super_admin", "admin"]);

export const PATCH = withAuth(async (req: NextRequest, { user }) => {
  const body = await readJson<{
    id?: string;
    action?: "approve" | "mark_paid" | "reject" | "autopay" | "refresh";
    note?: string;
    payoutReference?: string;
    confirmNoTransfer?: boolean;
    confirmProviderPaid?: boolean;
  }>(req);
  const id = body.id ?? "";
  const request = await db.withdrawalRequest.findUnique({ where: { id }, include: { reseller: true } });
  if (!request) return err("Withdrawal request not found", 404);

  if (body.action === "approve") {
    const approved = await db.$transaction(async (tx) => {
      const changed = await tx.withdrawalRequest.updateMany({
        where: { id, status: "pending" },
        data: { status: "approved", adminNote: body.note?.trim() || null, reviewedAt: new Date(), reviewedBy: user.id },
      });
      if (changed.count !== 1) return false;
      const reference = `withdrawal:${request.id}`;
      const debit = await tx.resellerEarningsLedger.findFirst({ where: { resellerId: request.resellerId, reference } });
      if (!debit) {
        await tx.resellerEarningsLedger.create({
          data: { resellerId: request.resellerId, creditMinor: 0, debitMinor: request.amountMinor, status: "withdrawn", reference },
        });
      }
      return true;
    });
    if (!approved) return err("This request has already been reviewed", 409, "wrong_state");
    await writeAudit({ actorId: user.id, action: "withdrawal.approved", entityType: "withdrawal_request", entityId: id, newValue: { amountMinor: request.amountMinor } });
    const updated = await db.withdrawalRequest.findUnique({ where: { id } });
    return ok({ request: updated, detail: "Approved; the reseller balance is held. Choose manual payment or DataMart Auto-pay." });
  }

  if (body.action === "mark_paid") {
    const suppliedReference = body.payoutReference?.trim().slice(0, 180) || null;
    const manualApproved = request.status === "approved" && !request.payoutReference;
    const confirmedReview = request.status === "review" && body.confirmProviderPaid === true && Boolean(suppliedReference || request.payoutReference);
    if (!manualApproved && !confirmedReview) {
      return err("Only a manual approved payout or a provider-confirmed review payout can be marked paid", 409, "wrong_state");
    }
    const updated = await db.withdrawalRequest.update({
      where: { id },
      data: {
        status: "paid",
        adminNote: body.note?.trim() || request.adminNote,
        payoutReference: suppliedReference || request.payoutReference,
        reviewedAt: new Date(),
        reviewedBy: user.id,
      },
    });
    await writeAudit({ actorId: user.id, action: "withdrawal.paid", entityType: "withdrawal_request", entityId: id, newValue: { payoutReference: updated.payoutReference, providerConfirmed: confirmedReview } });
    return ok({ request: updated, detail: confirmedReview ? "Marked paid after explicit provider confirmation" : "Manual payout marked paid" });
  }

  if (body.action === "reject") {
    const normalReject = ["pending", "approved"].includes(request.status) && !request.payoutReference;
    const reviewedNoTransfer = request.status === "review" && body.confirmNoTransfer === true;
    if (!normalReject && !reviewedNoTransfer) {
      return err("An in-flight or ambiguous payout cannot be rejected without confirming with DataMart that no transfer occurred", 409, "provider_reconciliation_required");
    }
    const updated = await db.$transaction(async (tx) => {
      const changed = await tx.withdrawalRequest.updateMany({
        where: { id, status: request.status },
        data: { status: "rejected", adminNote: body.note?.trim() || (reviewedNoTransfer ? "DataMart confirmed no transfer; held balance released" : "Rejected by admin"), reviewedAt: new Date(), reviewedBy: user.id },
      });
      if (changed.count !== 1) return null;
      if (request.status !== "pending") {
        await tx.resellerEarningsLedger.deleteMany({ where: { resellerId: request.resellerId, reference: `withdrawal:${request.id}` } });
      }
      return tx.withdrawalRequest.findUnique({ where: { id } });
    });
    if (!updated) return err("This request changed while it was being reviewed", 409, "wrong_state");
    await writeAudit({ actorId: user.id, action: "withdrawal.rejected", entityType: "withdrawal_request", entityId: id, newValue: { note: updated.adminNote, confirmedNoTransfer: reviewedNoTransfer } });
    return ok({ request: updated, detail: "Rejected; the held balance was released" });
  }

  if (body.action === "autopay") {
    if (request.status !== "approved" || request.payoutReference) {
      return err("Only an approved request with no existing DataMart payout can be auto-paid", 409, "wrong_state");
    }
    // Claim before the network request so two admins cannot start two transfers.
    const claim = await db.withdrawalRequest.updateMany({
      where: { id, status: "approved", payoutReference: null },
      data: { status: "processing", adminNote: "DataMart payout being submitted; reconcile before retrying if the request times out", reviewedAt: new Date(), reviewedBy: user.id },
    });
    if (claim.count !== 1) return err("This payout is already being processed or has changed state", 409, "wrong_state");

    const { createWithdrawal } = await import("@/lib/datamart");
    const result = await createWithdrawal({
      amount: request.amountMinor / 100,
      phoneNumber: request.recipientPhone,
      network: request.momoNetwork,
      recipientName: request.recipientName ?? undefined,
      clientRef: request.id,
    }).catch(() => null);

    if (!result || !result.ok) {
      const code = result?.code ?? "network_error";
      const statusCode = result?.httpStatus ?? null;
      const definitelyNotSent = ["withdrawal_not_configured", "dev_api_not_configured"].includes(code)
        || (statusCode !== null && statusCode >= 400 && statusCode < 500);
      const nextStatus = definitelyNotSent ? "approved" : "review";
      const detail = definitelyNotSent
        ? result?.message ?? "DataMart did not accept the payout; it remains approved for a safe retry or manual payment"
        : "DataMart's response was ambiguous. Do not retry or release funds until the provider confirms whether it paid.";
      const updated = await db.withdrawalRequest.update({
        where: { id },
        data: { status: nextStatus, adminNote: detail, reviewedAt: new Date(), reviewedBy: user.id },
      });
      await writeAudit({ actorId: user.id, action: definitelyNotSent ? "withdrawal.autopay_not_sent" : "withdrawal.autopay_ambiguous", entityType: "withdrawal_request", entityId: id, newValue: { code, httpStatus: statusCode, status: nextStatus } });
      if (definitelyNotSent) return err(detail, 502, "autopay_failed");
      return ok({ request: updated, detail });
    }

    const raw = (result.data ?? {}) as Record<string, unknown>;
    const data = raw.withdrawal && typeof raw.withdrawal === "object" ? raw.withdrawal as Record<string, unknown> : raw;
    const payoutReference = [data.reference, data.withdrawalReference, data.withdrawal_reference, data.transactionReference]
      .find((value) => typeof value === "string" && value.trim());
    const reference = typeof payoutReference === "string" ? payoutReference.trim().slice(0, 180) : null;
    const providerStatus = String(data.status ?? "processing").toLowerCase();
    const paid = ["completed", "paid", "success", "successful"].includes(providerStatus);
    const failed = ["failed", "rejected", "cancelled", "canceled"].includes(providerStatus);
    const nextStatus = paid ? "paid" : failed ? "rejected" : reference ? "processing" : "review";
    const nextNote = nextStatus === "review"
      ? "DataMart returned no payout reference. Confirm with the provider before retrying or releasing funds."
      : `DataMart payout ${providerStatus}${reference ? ` (${reference})` : ""}`;

    const updated = await db.$transaction(async (tx) => {
      if (nextStatus === "paid" || nextStatus === "rejected") {
        if (nextStatus === "rejected") {
          await tx.resellerEarningsLedger.deleteMany({ where: { resellerId: request.resellerId, reference: `withdrawal:${request.id}` } });
        } else {
          const debitReference = `withdrawal:${request.id}`;
          const debit = await tx.resellerEarningsLedger.findFirst({ where: { resellerId: request.resellerId, reference: debitReference } });
          if (!debit) {
            await tx.resellerEarningsLedger.create({ data: { resellerId: request.resellerId, creditMinor: 0, debitMinor: request.amountMinor, status: "withdrawn", reference: debitReference } });
          }
        }
      }
      return tx.withdrawalRequest.update({
        where: { id },
        data: { status: nextStatus, payoutReference: reference, adminNote: nextNote, reviewedAt: new Date(), reviewedBy: user.id },
      });
    });
    await writeAudit({ actorId: user.id, action: "withdrawal.autopay", entityType: "withdrawal_request", entityId: id, newValue: { payoutReference: reference, providerStatus, status: nextStatus } });
    return ok({ request: updated, detail: nextNote });
  }

  if (body.action === "refresh") {
    if (!["processing", "review"].includes(request.status) || !request.payoutReference) {
      return err("Only a DataMart payout in processing/review with a provider reference can be refreshed", 409, "not_refreshable");
    }
    const { withdrawalStatus } = await import("@/lib/datamart");
    const result = await withdrawalStatus(request.payoutReference);
    if (!result.ok) return err(result.message ?? "Could not refresh DataMart payout status", 502, "status_refresh_failed");
    const raw = (result.data ?? {}) as Record<string, unknown>;
    const nested = raw.withdrawal && typeof raw.withdrawal === "object" ? raw.withdrawal as Record<string, unknown> : raw;
    const providerStatus = String(nested.status ?? raw.status ?? "processing").toLowerCase();
    const failed = ["failed", "rejected", "cancelled", "canceled"].includes(providerStatus);
    const paid = ["completed", "paid", "success", "successful"].includes(providerStatus);
    const nextStatus = paid ? "paid" : failed ? "rejected" : ["processing", "pending", "queued", "in_progress"].includes(providerStatus) ? "processing" : "review";
    const updated = await db.$transaction(async (tx) => {
      if (nextStatus === "rejected") {
        await tx.resellerEarningsLedger.deleteMany({ where: { resellerId: request.resellerId, reference: `withdrawal:${request.id}` } });
      }
      return tx.withdrawalRequest.update({
        where: { id },
        data: {
          status: nextStatus,
          adminNote: nextStatus === "paid"
            ? "DataMart confirms the payout is paid"
            : nextStatus === "rejected"
              ? `DataMart payout ${providerStatus}; debit reversed`
              : `DataMart payout remains ${providerStatus}`,
          reviewedAt: new Date(),
          reviewedBy: user.id,
        },
      });
    });
    await writeAudit({ actorId: user.id, action: "withdrawal.status_refreshed", entityType: "withdrawal_request", entityId: id, oldValue: { status: request.status }, newValue: { status: nextStatus, providerStatus, payoutReference: request.payoutReference } });
    return ok({ request: updated, detail: updated.adminNote });
  }

  return err("Unknown action", 422, "bad_action");
}, ["super_admin", "admin"]);
