/**
 * Profit-sharing engine (the company system).
 *
 * Every completed sale credits the reseller who owns the storefront, and when
 * that reseller sits under a parent (sub-agent tree), a configurable override
 * share of the child's commission flows up to the parent. The platform keeps
 * the remainder - so a reseller sale never lands 100% on the admin.
 *
 * Idempotency: ledger rows are keyed by reference, so a sale credited through
 * the webhook AND through a poll/sync cannot double-pay.
 */
import { db } from "@/lib/db";

export interface CreditResult {
  credited: boolean;
  resellerCreditMinor: number;
  parentCreditMinor: number;
  parentResellerId: string | null;
  detail: string;
}

/**
 * Pure profit rule: the reseller's markup over the admin's base price is their
 * profit; a sale at exactly the base price earns the configured commission
 * (base-priced referral); a sale below base earns nothing (never reward a loss).
 * Sales without a base-price snapshot keep the commission model.
 */
export function resolveResellerCreditMinor(sellingPriceMinor: number, basePriceMinor: number | null | undefined, commissionBp: number): number {
  const commission = Math.round((sellingPriceMinor * commissionBp) / 10000);
  if (basePriceMinor == null) return commission;
  const margin = sellingPriceMinor - basePriceMinor;
  if (margin > 0) return margin;
  if (margin === 0) return commission;
  return 0;
}

/**
 * Credit a completed sale to the storefront's reseller and their parent.
 * reference must be unique per sale (order reference). orderId is set only
 * for InternalOrder-backed sales (PlatformLedgerEntry FK); MashUp and checker
 * sales pass null and carry the reference instead.
 */
export async function creditResellerForSale(input: {
  resellerId: string;
  reference: string;
  sellingPriceMinor: number;
  basePriceMinor?: number | null;
  orderId?: string | null;
}): Promise<CreditResult> {
  // InternalOrder-backed credits are authoritative earnings only after both
  // payment verification and provider-confirmed completion. Enforce this here
  // as well as at call sites so later callers cannot credit pending orders.
  if (input.orderId) {
    const order = await db.internalOrder.findUnique({ where: { id: input.orderId }, select: { resellerId: true, paymentStatus: true, supplierStatus: true } });
    if (!order || order.resellerId !== input.resellerId || order.paymentStatus !== "payment_verified" || order.supplierStatus !== "completed") {
      return { credited: false, resellerCreditMinor: 0, parentCreditMinor: 0, parentResellerId: null, detail: "order is not verified and completed" };
    }
  }
  const reseller = await db.reseller.findUnique({ where: { id: input.resellerId } });
  if (!reseller) return { credited: false, resellerCreditMinor: 0, parentCreditMinor: 0, parentResellerId: null, detail: "reseller not found" };

  // The reseller's visible markup is the source of truth for storefront sales.
  const credit = resolveResellerCreditMinor(input.sellingPriceMinor, input.basePriceMinor ?? null, reseller.commissionBp);
  const empty: CreditResult = { credited: false, resellerCreditMinor: credit, parentCreditMinor: 0, parentResellerId: reseller.parentResellerId ?? null, detail: "nothing to credit" };
  if (credit <= 0) return empty;

  // Idempotency: this sale's commission row must not exist yet.
  const existing = await db.resellerEarningsLedger.findFirst({
    where: { resellerId: reseller.id, reference: input.reference, creditMinor: { gt: 0 } },
  });
  if (existing) return { credited: false, resellerCreditMinor: credit, parentCreditMinor: 0, parentResellerId: reseller.parentResellerId ?? null, detail: "already credited" };

  await db.resellerEarningsLedger.create({
    data: {
      resellerId: reseller.id,
      orderId: input.orderId ?? null,
      creditMinor: credit,
      status: "available",
      reference: input.reference,
    },
  });
  if (input.orderId) {
    await db.platformLedgerEntry.create({
      data: { orderId: input.orderId, entryType: "commission", amountMinor: -credit, currency: "GHS", reference: input.reference },
    });
  } else {
    await db.platformLedgerEntry.create({
      data: { entryType: "commission", amountMinor: -credit, currency: "GHS", reference: input.reference },
    });
  }

  // Parent override: a share of the child's commission (company tree).
  let parentCredit = 0;
  let parentId: string | null = reseller.parentResellerId ?? null;
  if (parentId && parentId !== reseller.id) {
    const parent = await db.reseller.findUnique({ where: { id: parentId } });
    if (parent && parent.status === "active" && parent.subAgentOverrideBp > 0) {
      parentCredit = Math.round((credit * parent.subAgentOverrideBp) / 10000);
      if (parentCredit > 0) {
        const dup = await db.resellerEarningsLedger.findFirst({
          where: { resellerId: parent.id, reference: `override:${input.reference}` },
        });
        if (!dup) {
          await db.resellerEarningsLedger.create({
            data: {
              resellerId: parent.id,
              orderId: input.orderId ?? null,
              creditMinor: parentCredit,
              status: "available",
              reference: `override:${input.reference}`,
            },
          });
          await db.platformLedgerEntry.create({
            data: { orderId: input.orderId ?? null, entryType: "commission", amountMinor: -parentCredit, currency: "GHS", reference: `override:${input.reference}` },
          });
        }
      }
    } else if (!parent) {
      parentId = null;
    }
  }

  return {
    credited: true,
    resellerCreditMinor: credit,
    parentCreditMinor: parentCredit,
    parentResellerId: parentId,
    detail: `reseller credited ${credit}pesewas${parentCredit ? `, parent override ${parentCredit}pesewas` : ""}`,
  };
}

/** Available balance in pesewas: credits minus paid/held debits and pending holds.
 *  Pending manual requests reserve funds through the request table until marked
 *  paid or rejected; legacy approved/queued/processing rows use held ledger debits. */
type BalanceReader = Pick<typeof db, "resellerEarningsLedger" | "withdrawalRequest" | "adminPayout">;

export async function resellerAvailableBalanceMinor(resellerId: string, client: BalanceReader = db): Promise<number> {
  const [totals, held, adminHeld] = await Promise.all([
    client.resellerEarningsLedger.aggregate({
      where: { resellerId, status: { in: ["available", "held", "withdrawn"] } },
      _sum: { creditMinor: true, debitMinor: true },
    }),
    client.withdrawalRequest.aggregate({
      where: { resellerId, status: "pending" },
      _sum: { amountMinor: true },
    }),
    client.adminPayout.aggregate({
      where: { resellerId, kind: "reseller", status: { in: ["pending", "processing", "review"] } },
      _sum: { amountMinor: true },
    }),
  ]);
  const credit = totals._sum.creditMinor ?? 0;
  const debit = totals._sum.debitMinor ?? 0;
  const pending = held._sum.amountMinor ?? 0;
  const adminPending = adminHeld._sum.amountMinor ?? 0;
  return credit - debit - pending - adminPending;
}
