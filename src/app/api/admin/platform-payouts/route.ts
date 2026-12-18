import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { normalizeGhanaPhone, detectNetwork } from "@/lib/phone";
import { resellerAvailableBalanceMinor } from "@/lib/profit";
import { writeAudit } from "@/lib/audit";
import { DATAMART_WITHDRAWAL_WINDOW_LABEL, isDataMartWithdrawalWindowOpen } from "@/lib/datamart-withdrawal-window";

function readWithdrawalResult(value: unknown): { reference: string | null; status: string } {
  const outer = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const inner = outer.withdrawal && typeof outer.withdrawal === "object" ? outer.withdrawal as Record<string, unknown> : outer;
  const reference = [inner.reference, inner.withdrawalReference, inner.withdrawal_reference, inner.transactionReference]
    .find((item) => typeof item === "string" && item.trim());
  return { reference: typeof reference === "string" ? reference.trim().slice(0, 180) : null, status: String(inner.status ?? "processing").toLowerCase() };
}

function parseAmountMinor(value: string | number | undefined): number | null {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  const raw = String(value).trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(raw)) return null;
  const amount = Math.round(Number(raw) * 100);
  return Number.isSafeInteger(amount) && amount > 0 && amount <= 2_147_483_647 ? amount : null;
}

/** GET: admin payout history and eligible reseller beneficiaries. */
export const GET = withAuth(async () => {
  const [payouts, resellers, groupedTotals] = await Promise.all([
    db.adminPayout.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { reseller: { select: { storeName: true, username: true, code: true } } },
    }),
    db.reseller.findMany({
      where: { status: "active" },
      orderBy: { storeName: "asc" },
      select: { id: true, storeName: true, username: true, code: true },
    }),
    db.adminPayout.groupBy({ by: ["status"], _count: { _all: true }, _sum: { amountMinor: true } }),
  ]);
  const sum = (statuses: string[], field: "_count" | "_sum") => groupedTotals
    .filter((item) => statuses.includes(item.status))
    .reduce((total, item) => total + (field === "_count" ? item._count._all : item._sum.amountMinor ?? 0), 0);
  return ok({ payouts, resellers, summary: {
    total: sum(groupedTotals.map((item) => item.status), "_count"),
    pending: sum(["pending", "processing", "review"], "_count"),
    paid: sum(["paid"], "_count"),
    failed: sum(["failed", "rejected"], "_count"),
    paidMinor: sum(["paid"], "_sum"),
    awaitingMinor: sum(["pending", "processing", "review"], "_sum"),
  } });
}, ["super_admin", "admin"]);

/** POST: create a manual record or dispatch one explicit DataMart wallet payout. */
export const POST = withAuth(async (req: NextRequest, { user }) => {
  const body = await readJson<{
    kind?: "platform" | "reseller";
    method?: "manual" | "datamart";
    resellerId?: string;
    amountGhs?: string | number;
    momoPhone?: string;
    recipientName?: string;
    payoutReference?: string;
    note?: string;
    balanceOverride?: boolean;
    confirmDataMart?: boolean;
  }>(req);

  const kind = body.kind;
  const method = body.method;
  if (kind !== "platform" && kind !== "reseller") return err("Choose a platform or reseller payout", 422, "invalid_kind");
  if (method !== "manual" && method !== "datamart") return err("Choose manual tracking or a DataMart payout", 422, "invalid_method");
  if (method === "datamart" && body.confirmDataMart !== true) return err("Confirm that this will submit a real payout from the DataMart developer wallet", 422, "payout_confirmation_required");
  if (method === "datamart" && !isDataMartWithdrawalWindowOpen()) return err(`DataMart payouts can only be submitted during ${DATAMART_WITHDRAWAL_WINDOW_LABEL}`, 403, "withdrawal_window_closed");
  const amountMinor = parseAmountMinor(body.amountGhs);
  if (!amountMinor) return err("Enter a positive GHS amount with up to two decimal places", 422, "invalid_amount");
  if (method === "datamart" && amountMinor < 1000) return err("DataMart withdrawals require at least GHS 10.00; manual tracking can record smaller amounts", 422, "below_datamart_minimum");

  if (typeof body.momoPhone !== "string") return err("Enter a valid Ghana mobile number", 422, "invalid_phone");
  const phone = normalizeGhanaPhone(body.momoPhone ?? "");
  if (!phone) return err("Enter a valid Ghana mobile number (e.g. 024 123 4567, 053 123 4567 or +233 24 123 4567)", 422, "invalid_phone");
  const network = detectNetwork(phone);
  if (!network) return err("The mobile prefix is not mapped to a supported MoMo network", 422, "invalid_network");

  let reseller: { id: string; storeName: string | null; username: string; status: string } | null = null;
  if (kind === "reseller") {
    if (typeof body.resellerId !== "string" || !body.resellerId.trim()) return err("Select a reseller beneficiary", 422, "reseller_required");
    reseller = await db.reseller.findUnique({ where: { id: body.resellerId }, select: { id: true, storeName: true, username: true, status: true } });
    if (!reseller || reseller.status !== "active") return err("Selected reseller is not active", 404, "reseller_not_found");
    // Balance validation and the pending hold are inserted in one serializable transaction below.
  } else if (body.resellerId) {
    return err("A platform payout cannot be assigned to a reseller", 422, "unexpected_reseller");
  }

  const overrideUsed = kind === "reseller" && body.balanceOverride === true;
  const rawNote = typeof body.note === "string" ? body.note.trim() : "";
  const note = [rawNote, overrideUsed ? "Admin-authorized payout may exceed reseller balance." : null].filter(Boolean).join(" ").slice(0, 1000) || null;
  const manualReference = method === "manual" && typeof body.payoutReference === "string" ? body.payoutReference.trim().slice(0, 180) || null : null;
  const creation = await db.$transaction(async (tx) => {
    let availableMinor: number | null = null;
    if (reseller) {
      availableMinor = await resellerAvailableBalanceMinor(reseller.id, tx);
      if (amountMinor > availableMinor && !overrideUsed) return { payout: null, availableMinor };
    }
    const payout = await tx.adminPayout.create({
      data: {
        kind,
        method,
        resellerId: reseller?.id ?? null,
        amountMinor,
        momoNetwork: network,
        recipientPhone: `0${phone.slice(4)}`,
        recipientName: typeof body.recipientName === "string" ? body.recipientName.trim().slice(0, 120) || null : null,
        payoutReference: manualReference,
        status: method === "datamart" ? "processing" : "pending",
        adminNote: note,
        createdByUserId: user.id,
      },
    });
    return { payout, availableMinor };
  }, { isolationLevel: "Serializable" });
  if (!creation.payout) {
    const availableMinor = creation.availableMinor ?? 0;
    return err(`Amount exceeds the reseller's available balance (${(availableMinor / 100).toFixed(2)} GHS). Enable the override only if this is intentional.`, 422, "balance_override_required");
  }
  let payout = creation.payout;

  if (method === "datamart") {
    const { createWithdrawal } = await import("@/lib/datamart");
    const result = await createWithdrawal({
      amount: amountMinor / 100,
      phoneNumber: payout.recipientPhone,
      network,
      recipientName: payout.recipientName ?? undefined,
      clientRef: payout.id,
    });
    if (!result.ok) {
      const definitelyNotSent = ["withdrawal_not_configured", "dev_api_not_configured", "withdrawal_window_closed"].includes(result.code ?? "")
        || [400, 401, 403, 404, 422].includes(result.httpStatus ?? 0);
      const uncertain = !definitelyNotSent;
      payout = await db.adminPayout.update({
        where: { id: payout.id },
        data: {
          status: uncertain ? "review" : "failed",
          adminNote: [note, result.message ?? "DataMart payout was not confirmed", uncertain ? "Upstream outcome is ambiguous; reconcile before retrying." : null].filter(Boolean).join(" ").slice(0, 1000),
        },
      });
      await writeAudit({ actorId: user.id, action: "admin_payout.datamart_unconfirmed", entityType: "admin_payout", entityId: payout.id, newValue: { kind, resellerId: reseller?.id, amountMinor, network, ambiguous: uncertain } });
      return ok({ payout, dispatch: { ok: false, message: result.message ?? "DataMart payout could not be confirmed" } }, 201);
    }

    const upstream = readWithdrawalResult(result.data);
    const upstreamStatus = upstream.status;
    const status = ["completed", "success", "paid"].includes(upstreamStatus)
      ? "paid"
      : ["failed", "rejected", "cancelled"].includes(upstreamStatus)
        ? "failed"
        : upstreamStatus === "review" || !upstream.reference
          ? "review"
          : "processing";
    payout = await db.$transaction(async (tx) => {
      const updated = await tx.adminPayout.update({
        where: { id: payout.id },
        data: { status, payoutReference: upstream.reference, adminNote: [note, `DataMart status: ${upstreamStatus}`].filter(Boolean).join(" ").slice(0, 1000) },
      });
      if (reseller && status === "paid") {
        await tx.resellerEarningsLedger.create({ data: { resellerId: reseller.id, creditMinor: 0, debitMinor: amountMinor, status: "withdrawn", reference: `admin-payout:${updated.id}` } });
      }
      return updated;
    });
    await writeAudit({ actorId: user.id, action: "admin_payout.datamart_dispatched", entityType: "admin_payout", entityId: payout.id, newValue: { kind, resellerId: reseller?.id, amountMinor, network, status, payoutReference: payout.payoutReference } });
    return ok({ payout, dispatch: { ok: true, message: `DataMart payout status: ${upstreamStatus}` } }, 201);
  }

  await writeAudit({ actorId: user.id, action: "admin_payout.manual_requested", entityType: "admin_payout", entityId: payout.id, newValue: { kind, resellerId: reseller?.id, amountMinor, network, recipientPhone: payout.recipientPhone, balanceOverride: overrideUsed } });
  return ok({ payout, dispatch: { ok: true, message: "Manual payout recorded; mark it paid after the transfer is confirmed." } }, 201);
}, ["super_admin", "admin"]);

/** PATCH: confirm manual payouts, refresh DataMart status, or resolve ambiguous outcomes. */
export const PATCH = withAuth(async (req: NextRequest, { user }) => {
  const body = await readJson<{ id?: string; action?: "mark_paid" | "reject" | "refresh"; payoutReference?: string; note?: string; confirmNoTransfer?: boolean; confirmProviderPaid?: boolean }>(req);
  if (typeof body.id !== "string" || !body.id.trim() || !["mark_paid", "reject", "refresh"].includes(body.action ?? "")) return err("A payout id and valid action are required", 422, "invalid_action");
  const current = await db.adminPayout.findUnique({ where: { id: body.id } });
  if (!current) return err("Admin payout not found", 404, "payout_not_found");
  if (body.action === "mark_paid" && current.method === "datamart" && current.status === "review" && (body.confirmProviderPaid !== true || typeof body.payoutReference !== "string" || !body.payoutReference.trim())) {
    return err("Reconcile the ambiguous transfer with DataMart and provide its confirmed payout reference before marking it paid", 422, "provider_reconciliation_required");
  }

  if (body.action === "refresh") {
    if (current.method !== "datamart" || !["processing", "review"].includes(current.status) || !current.payoutReference) {
      return err("Only a processing or review DataMart payout with a provider reference can be refreshed", 409, "not_refreshable");
    }
    const { withdrawalStatus } = await import("@/lib/datamart");
    const upstreamResult = await withdrawalStatus(current.payoutReference);
    if (!upstreamResult.ok) return err(upstreamResult.message ?? "Could not refresh DataMart payout status", 502, "status_refresh_failed");
    const data = readWithdrawalResult(upstreamResult.data);
    const upstreamStatus = data.status;
    const nextStatus = ["completed", "success", "paid"].includes(upstreamStatus)
      ? "paid"
      : ["failed", "rejected", "cancelled"].includes(upstreamStatus)
        ? "failed"
        : upstreamStatus === "review"
          ? "review"
          : "processing";
    const changed = await db.$transaction(async (tx) => {
      const update = await tx.adminPayout.updateMany({
        where: { id: current.id, status: { in: ["processing", "review"] } },
        data: { status: nextStatus, adminNote: `DataMart status refreshed: ${upstreamStatus}`, reviewedAt: new Date(), reviewedByUserId: user.id },
      });
      if (update.count !== 1) return false;
      if (current.kind === "reseller" && current.resellerId) {
        const debitRef = `admin-payout:${current.id}`;
        const reversalRef = `admin-payout-reversal:${current.id}`;
        const debit = await tx.resellerEarningsLedger.findFirst({ where: { resellerId: current.resellerId, reference: debitRef } });
        if (nextStatus === "paid" && !debit) {
          await tx.resellerEarningsLedger.create({ data: { resellerId: current.resellerId, creditMinor: 0, debitMinor: current.amountMinor, status: "withdrawn", reference: debitRef } });
        } else if (nextStatus === "failed" && debit) {
          const reversal = await tx.resellerEarningsLedger.findFirst({ where: { resellerId: current.resellerId, reference: reversalRef } });
          if (!reversal) await tx.resellerEarningsLedger.create({ data: { resellerId: current.resellerId, creditMinor: current.amountMinor, debitMinor: 0, status: "available", reference: reversalRef } });
        }
      }
      return true;
    });
    if (!changed) return err("Payout changed in another request; refresh before continuing", 409, "concurrent_update");
    await writeAudit({ actorId: user.id, action: "admin_payout.status_refreshed", entityType: "admin_payout", entityId: current.id, oldValue: { status: current.status }, newValue: { status: nextStatus, upstreamStatus } });
    return ok({ id: current.id, status: nextStatus, detail: `DataMart reports ${upstreamStatus}.` });
  }

  if (!["pending", "review"].includes(current.status)) return err(`Payout is already ${current.status}; only pending or review records can be resolved`, 409, "wrong_state");
  if (body.action === "reject" && current.method === "datamart" && current.status === "review" && body.confirmNoTransfer !== true) {
    return err("Before rejecting an ambiguous DataMart payout, confirm that the provider shows no transfer was made", 422, "provider_reconciliation_required");
  }

  const nextStatus = body.action === "mark_paid" ? "paid" : "rejected";
  const payoutReference = typeof body.payoutReference === "string" ? body.payoutReference.trim().slice(0, 180) || current.payoutReference : current.payoutReference;
  const reviewNote = typeof body.note === "string" ? body.note.trim().slice(0, 1000) || current.adminNote : current.adminNote;
  const result = await db.$transaction(async (tx) => {
    const changed = await tx.adminPayout.updateMany({
      where: { id: current.id, status: { in: ["pending", "review"] } },
      data: {
        status: nextStatus,
        payoutReference,
        adminNote: reviewNote,
        reviewedByUserId: user.id,
        reviewedAt: new Date(),
      },
    });
    if (changed.count !== 1) return false;
    if (nextStatus === "paid" && current.kind === "reseller" && current.resellerId) {
      const reference = `admin-payout:${current.id}`;
      const existing = await tx.resellerEarningsLedger.findFirst({ where: { resellerId: current.resellerId, reference } });
      if (!existing) {
        await tx.resellerEarningsLedger.create({
          data: { resellerId: current.resellerId, creditMinor: 0, debitMinor: current.amountMinor, status: "withdrawn", reference },
        });
      }
    }
    if (nextStatus === "rejected" && current.method === "datamart" && current.status === "review" && current.kind === "reseller" && current.resellerId) {
      const debitRef = `admin-payout:${current.id}`;
      const reversalRef = `admin-payout-reversal:${current.id}`;
      const debit = await tx.resellerEarningsLedger.findFirst({ where: { resellerId: current.resellerId, reference: debitRef } });
      const reversal = await tx.resellerEarningsLedger.findFirst({ where: { resellerId: current.resellerId, reference: reversalRef } });
      if (debit && !reversal) {
        await tx.resellerEarningsLedger.create({ data: { resellerId: current.resellerId, creditMinor: current.amountMinor, debitMinor: 0, status: "available", reference: reversalRef } });
      }
    }
    return true;
  });
  if (!result) return err("Payout changed in another request; refresh before continuing", 409, "concurrent_update");

  await writeAudit({ actorId: user.id, action: `admin_payout.${nextStatus}`, entityType: "admin_payout", entityId: current.id, oldValue: { status: current.status }, newValue: { status: nextStatus, payoutReference, note: reviewNote, confirmNoTransfer: body.confirmNoTransfer === true, confirmProviderPaid: body.confirmProviderPaid === true } });
  return ok({ id: current.id, status: nextStatus });
}, ["super_admin", "admin"]);

/** DELETE: remove only safely closed/manual records; retain an audit snapshot. */
export const DELETE = withAuth(async (req: NextRequest, { user }) => {
  const id = new URL(req.url).searchParams.get("id")?.trim();
  if (!id) return err("A payout id is required", 422, "payout_id_required");
  const current = await db.adminPayout.findUnique({ where: { id }, include: { reseller: { select: { storeName: true, username: true } } } });
  if (!current) return err("Admin payout not found", 404, "payout_not_found");
  if (!["pending", "failed", "rejected"].includes(current.status)) {
    return err("Only pending manual requests or closed failed/cancelled records can be deleted. Paid and in-progress transfers must remain in history.", 409, "payout_not_deletable");
  }
  await db.$transaction(async (tx) => {
    await tx.adminPayout.delete({ where: { id } });
    await tx.auditLog.create({ data: {
      actorId: user.id,
      action: "admin_payout.deleted",
      entityType: "admin_payout",
      entityId: id,
      oldValue: JSON.stringify(current),
      newValue: JSON.stringify({ deletedAt: new Date().toISOString() }),
    } });
  });
  return ok({ id, deleted: true });
}, ["super_admin", "admin"]);
