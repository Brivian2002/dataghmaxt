import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { writeAudit } from "@/lib/audit";

/**
 * GET|PATCH /api/admin/withdrawals
 * Reseller payouts are manual: request funds stay reserved while queued, and
 * admins record the payout only after they have sent it.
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
    action?: "mark_paid" | "reject" | "refresh";
    note?: string;
    payoutReference?: string;
    confirmNoTransfer?: boolean;
    confirmProviderPaid?: boolean;
  }>(req);
  const id = body.id ?? "";
  const request = await db.withdrawalRequest.findUnique({ where: { id }, include: { reseller: true } });
  if (!request) return err("Withdrawal request not found", 404);

  if (body.action === "mark_paid") {
    const suppliedReference = body.payoutReference?.trim().slice(0, 180) || null;
    const manualQueueRequest = ["pending", "approved", "queued"].includes(request.status) && !request.payoutReference;
    const confirmedReview = request.status === "review" && body.confirmProviderPaid === true && Boolean(suppliedReference || request.payoutReference);
    if (!manualQueueRequest && !confirmedReview) {
      return err("Only a queued manual payout or a provider-confirmed review payout can be marked paid", 409, "wrong_state");
    }
    const updated = await db.$transaction(async (tx) => {
      const reviewedAt = new Date();
      const changed = await tx.withdrawalRequest.updateMany({
        where: { id, status: request.status, payoutReference: request.payoutReference, reviewedAt: request.reviewedAt },
        data: {
          status: "paid",
          adminNote: body.note?.trim() || request.adminNote,
          payoutReference: suppliedReference || request.payoutReference,
          reviewedAt,
          reviewedBy: user.id,
        },
      });
      if (changed.count !== 1) return null;
      const debitReference = `withdrawal:${request.id}`;
      const debit = await tx.resellerEarningsLedger.findFirst({ where: { resellerId: request.resellerId, reference: debitReference } });
      if (!debit) {
        await tx.resellerEarningsLedger.create({
          data: { resellerId: request.resellerId, creditMinor: 0, debitMinor: request.amountMinor, status: "withdrawn", reference: debitReference },
        });
      } else if (debit.status !== "withdrawn") {
        await tx.resellerEarningsLedger.update({ where: { id: debit.id }, data: { status: "withdrawn" } });
      }
      return tx.withdrawalRequest.findUnique({ where: { id } });
    });
    if (!updated) return err("This request changed while it was being reviewed", 409, "wrong_state");
    await writeAudit({ actorId: user.id, action: "withdrawal.paid", entityType: "withdrawal_request", entityId: id, newValue: { payoutReference: updated.payoutReference, providerConfirmed: confirmedReview } });
    return ok({ request: updated, detail: confirmedReview ? "Marked paid after explicit provider confirmation" : "Manual payout recorded as paid; the withdrawal is now deducted from the reseller balance" });
  }

  if (body.action === "reject") {
    const normalReject = ["pending", "approved", "queued"].includes(request.status) && !request.payoutReference;
    const reviewedNoTransfer = request.status === "review" && body.confirmNoTransfer === true;
    if (!normalReject && !reviewedNoTransfer) {
      return err("An in-flight or ambiguous payout cannot be rejected without confirming with DataMart that no transfer occurred", 409, "provider_reconciliation_required");
    }
    const updated = await db.$transaction(async (tx) => {
      const reviewedAt = new Date();
      const changed = await tx.withdrawalRequest.updateMany({
        where: { id, status: request.status, payoutReference: request.payoutReference, reviewedAt: request.reviewedAt },
        data: { status: "rejected", adminNote: body.note?.trim() || (reviewedNoTransfer ? "DataMart confirmed no transfer; held balance released" : request.status === "queued" ? "Legacy queued request canceled before manual payout" : "Rejected by admin"), reviewedAt, reviewedBy: user.id },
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
      const reviewedAt = new Date();
      const changed = await tx.withdrawalRequest.updateMany({
        where: { id, status: request.status, payoutReference: request.payoutReference, reviewedAt: request.reviewedAt },
        data: {
          status: nextStatus,
          adminNote: nextStatus === "paid"
            ? "DataMart confirms the payout is paid"
            : nextStatus === "rejected"
              ? `DataMart payout ${providerStatus}; debit reversed`
              : `DataMart payout remains ${providerStatus}`,
          reviewedAt,
          reviewedBy: user.id,
        },
      });
      if (changed.count !== 1) return null;
      if (nextStatus === "rejected") {
        await tx.resellerEarningsLedger.deleteMany({ where: { resellerId: request.resellerId, reference: `withdrawal:${request.id}` } });
      } else if (nextStatus === "paid") {
        const debitReference = `withdrawal:${request.id}`;
        const debit = await tx.resellerEarningsLedger.findFirst({ where: { resellerId: request.resellerId, reference: debitReference } });
        if (!debit) {
          await tx.resellerEarningsLedger.create({
            data: { resellerId: request.resellerId, creditMinor: 0, debitMinor: request.amountMinor, status: "withdrawn", reference: debitReference },
          });
        } else if (debit.status !== "withdrawn") {
          await tx.resellerEarningsLedger.update({ where: { id: debit.id }, data: { status: "withdrawn" } });
        }
      }
      return tx.withdrawalRequest.findUnique({ where: { id } });
    });
    if (!updated) return err("This request changed while DataMart status was being refreshed; reload before taking another action", 409, "wrong_state");
    await writeAudit({ actorId: user.id, action: "withdrawal.status_refreshed", entityType: "withdrawal_request", entityId: id, oldValue: { status: request.status }, newValue: { status: nextStatus, providerStatus, payoutReference: request.payoutReference } });
    return ok({ request: updated, detail: updated.adminNote });
  }

  return err("Unknown action", 422, "bad_action");
}, ["super_admin", "admin"]);
