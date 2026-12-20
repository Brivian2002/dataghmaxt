import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { requireResellerProfile, resellerForbidden } from "@/lib/reseller";
import { resellerAvailableBalanceMinor } from "@/lib/profit";
import { normalizeGhanaPhone, detectNetwork } from "@/lib/phone";
import { writeAudit } from "@/lib/audit";

/**
 * GET|POST /api/reseller/withdrawals
 * GET: history + available balance (credits - debits - held requests).
 * POST: request a MoMo payout. Minimum GHS 10 (documented payout floor);
 * the amount leaves the available balance while the request is pending.
 */
export const GET = withAuth(async (_req, { user }) => {
  const reseller = await requireResellerProfile(user);
  if (!reseller) return resellerForbidden();
  const [availableMinor, requests] = await Promise.all([
    resellerAvailableBalanceMinor(reseller.id),
    db.withdrawalRequest.findMany({
      where: { resellerId: reseller.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);
  return ok({ availableMinor, requests, withdrawalWindow: { open: true, serverTime: new Date().toISOString() } });
}, ["reseller"]);

export const POST = withAuth(async (req: NextRequest, { user }) => {
  const reseller = await requireResellerProfile(user);
  if (!reseller) return resellerForbidden();

  const body = await readJson<{ amountMinor?: number; amountCedis?: number; momoPhone?: string; momoNetwork?: string; recipientName?: string }>(req);
  const amountMinor = Number.isFinite(Number(body.amountMinor))
    ? Math.round(Number(body.amountMinor))
    : Number.isFinite(Number(body.amountCedis))
      ? Math.round(Number(body.amountCedis) * 100)
      : 0;
  if (!amountMinor || amountMinor < 1000) return err("Minimum withdrawal is GHC 10", 422, "amount_too_small");

  const phone = normalizeGhanaPhone(body.momoPhone ?? "");
  if (!phone) return err("Enter the MoMo number that should receive the payment (e.g. 024 123 4567)", 422, "invalid_phone");
  const network = detectNetwork(phone);
  if (!network) return err("That number is not a recognised Ghana MoMo network", 422, "invalid_network");
  if (body.momoNetwork && body.momoNetwork !== network) {
    return err(`That number is a ${network} line - select ${network} as the MoMo network`, 422, "network_mismatch");
  }

  let reservation: { kind: "created"; request: Awaited<ReturnType<typeof db.withdrawalRequest.create>> }
    | { kind: "insufficient"; availableMinor: number };
  try {
    reservation = await db.$transaction(async (tx) => {
      const availableMinor = await resellerAvailableBalanceMinor(reseller.id, tx);
      if (amountMinor > availableMinor) return { kind: "insufficient" as const, availableMinor };
      const request = await tx.withdrawalRequest.create({
        data: {
          resellerId: reseller.id,
          amountMinor,
          method: "momo",
          momoNetwork: network,
          recipientPhone: `0${phone.slice(4)}`,
          recipientName: body.recipientName?.trim() || null,
          status: "pending",
        },
      });
      return { kind: "created" as const, request };
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2034") {
      return err("Your balance changed while the request was being submitted. Refresh and try again.", 409, "balance_changed");
    }
    throw error;
  }
  if (reservation.kind === "insufficient") {
    return err(`Amount exceeds your available balance (${(reservation.availableMinor / 100).toFixed(2)} GHS)`, 422, "insufficient_balance");
  }
  const request = reservation.request;
  await writeAudit({
    actorId: user.id,
    action: "withdrawal.requested",
    entityType: "withdrawal_request",
    entityId: request.id,
    newValue: { amountMinor, network, recipient: request.recipientPhone },
  });
  return ok({ request }, 201);
}, ["reseller"]);
