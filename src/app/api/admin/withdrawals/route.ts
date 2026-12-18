import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { writeAudit } from "@/lib/audit";

/**
 * GET|PATCH /api/admin/withdrawals
 * GET: withdrawal queue (all statuses) + summary.
 * PATCH actions:
 *  - approve        : funds move out of the agent's balance (debit entry);
 *                     admin pays the MoMo manually, then marks paid.
 *  - mark_paid      : payout confirmed (manual MoMo reference recorded).
 *  - reject         : release the held funds back to the agent.
 *  - autopay        : dispatch the payout through the documented DataMart
 *                     withdrawal API (HMAC-signed) from the platform wallet.
 *  - refresh        : reconcile an async DataMart payout before marking it paid.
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
  const body = await readJson<{ id?: string; action?: "approve" | "mark_paid" | "reject" | "autopay" | "refresh"; note?: string; payoutReference?: string }>(req);
  const id = body.id ?? "";
  const request = await db.withdrawalRequest.findUnique({ where: { id }, include: { reseller: true } });
  if (!request) return err("Withdrawal request not found", 404);

  if (body.action === "approve") {
    if (request.status !== "pending") return err(`Request is already ${request.status}`, 409, "wrong_state");
    const dup = await db.resellerEarningsLedger.findFirst({ where: { resellerId: request.resellerId, reference: `withdrawal:${request.id}` } });
    if (!dup) {
      await db.resellerEarningsLedger.create({
        data: { resellerId: request.resellerId, creditMinor: 0, debitMinor: request.amountMinor, status: "withdrawn", reference: `withdrawal:${request.id}` },
      });
    }
    const updated = await db.withdrawalRequest.update({
      where: { id },
      data: { status: "approved", adminNote: body.note?.trim() || null, reviewedAt: new Date(), reviewedBy: user.id },
    });
    await writeAudit({ actorId: user.id, action: "withdrawal.approved", entityType: "withdrawal_request", entityId: id, newValue: { amountMinor: request.amountMinor } });
    return ok({ request: updated, detail: "Approved - pay the MoMo payout, then mark it paid" });
  }

  if (body.action === "mark_paid") {
    if (request.status !== "approved") return err("Approve the request before marking it paid", 409, "wrong_state");
    const updated = await db.withdrawalRequest.update({
      where: { id },
      data: { status: "paid", adminNote: body.note?.trim() || request.adminNote, payoutReference: body.payoutReference?.trim() || request.payoutReference, reviewedAt: new Date(), reviewedBy: user.id },
    });
    await writeAudit({ actorId: user.id, action: "withdrawal.paid", entityType: "withdrawal_request", entityId: id, newValue: { payoutReference: updated.payoutReference } });
    return ok({ request: updated, detail: "Marked as paid" });
  }

  if (body.action === "reject") {
    if (! ["pending", "approved"].includes(request.status)) return err(`Request is already ${request.status}`, 409, "wrong_state");
    // Release held funds (debit reversal) when it was already approved.
    if (request.status === "approved") {
      await db.resellerEarningsLedger.deleteMany({ where: { resellerId: request.resellerId, reference: `withdrawal:${request.id}` } });
    }
    const updated = await db.withdrawalRequest.update({
      where: { id },
      data: { status: "rejected", adminNote: body.note?.trim() || "Rejected by admin", reviewedAt: new Date(), reviewedBy: user.id },
    });
    await writeAudit({ actorId: user.id, action: "withdrawal.rejected", entityType: "withdrawal_request", entityId: id, newValue: { note: updated.adminNote } });
    return ok({ request: updated, detail: "Rejected - funds released back to the agent" });
  }

  if (body.action === "autopay") {
    if (request.status !== "approved") return err("Approve the request first - only approved withdrawals can be auto-paid", 409, "wrong_state");
    const { createWithdrawal } = await import("@/lib/datamart");
    const result = await createWithdrawal({
      amount: request.amountMinor / 100,
      phoneNumber: request.recipientPhone,
      network: request.momoNetwork,
      recipientName: request.recipientName ?? undefined,
      clientRef: request.id,
    });
    if (!result.ok) {
      return err(result.message ?? "DataMart payout failed - pay manually instead", 502, "autopay_failed");
    }
    const data = result.data as { reference?: string; status?: string } | null;
    const dup = await db.resellerEarningsLedger.findFirst({ where: { resellerId: request.resellerId, reference: `withdrawal:${request.id}` } });
    if (!dup) {
      await db.resellerEarningsLedger.create({
        data: { resellerId: request.resellerId, creditMinor: 0, debitMinor: request.amountMinor, status: "withdrawn", reference: `withdrawal:${request.id}` },
      });
    }
    const updated = await db.withdrawalRequest.update({
      where: { id },
      data: {
        status: data?.status === "completed" ? "paid" : "approved",
        payoutReference: data?.reference ?? null,
        adminNote: body.note?.trim() || "Paid via DataMart withdrawal API",
        reviewedAt: new Date(),
        reviewedBy: user.id,
      },
    });
    await writeAudit({ actorId: user.id, action: "withdrawal.autopay", entityType: "withdrawal_request", entityId: id, newValue: { payoutReference: data?.reference ?? null } });
    return ok({ request: updated, detail: `DataMart payout ${data?.status ?? "processing"} (${data?.reference ?? "no reference"})` });
  }

  if (body.action === "refresh") {
    if (request.status !== "approved" || !request.payoutReference) return err("Only an approved DataMart payout with a provider reference can be refreshed", 409, "not_refreshable");
    const { withdrawalStatus } = await import("@/lib/datamart");
    const result = await withdrawalStatus(request.payoutReference);
    if (!result.ok) return err(result.message ?? "Could not refresh DataMart payout status", 502, "status_refresh_failed");
    const raw = (result.data ?? {}) as Record<string, unknown>;
    const nested = raw.withdrawal && typeof raw.withdrawal === "object" ? raw.withdrawal as Record<string, unknown> : raw;
    const status = String(nested.status ?? raw.status ?? "processing").toLowerCase();
    if (["failed", "rejected", "cancelled", "canceled"].includes(status)) {
      await db.resellerEarningsLedger.deleteMany({ where: { resellerId: request.resellerId, reference: `withdrawal:${request.id}` } });
      const updated = await db.withdrawalRequest.update({ where: { id }, data: { status: "rejected", adminNote: `DataMart payout ${status}; debit reversed`, reviewedAt: new Date(), reviewedBy: user.id } });
      return ok({ request: updated, detail: `DataMart reports ${status}; funds returned to the reseller balance` });
    }
    if (["completed", "paid", "success", "successful"].includes(status)) {
      const updated = await db.withdrawalRequest.update({ where: { id }, data: { status: "paid", adminNote: body.note?.trim() || "Paid via DataMart withdrawal API", reviewedAt: new Date(), reviewedBy: user.id } });
      return ok({ request: updated, detail: "DataMart confirms the payout is paid" });
    }
    return ok({ request, detail: `DataMart payout remains ${status}` });
  }

  return err("Unknown action", 422, "bad_action");
}, ["super_admin", "admin"]);
