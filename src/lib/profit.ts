/**
 * Profit-sharing engine for reseller storefront sales.
 *
 * The reseller receives only the customer's markup above the immutable base
 * price (or the configured commission on base-priced/legacy sales). The admin
 * share is the remaining base margin after supplier cost, gateway fees and any
 * parent override, derived independently from the platform ledger.
 */
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

export interface CreditResult {
  credited: boolean;
  resellerCreditMinor: number;
  parentCreditMinor: number;
  parentResellerId: string | null;
  detail: string;
}

type ProfitTx = Prisma.TransactionClient;

/** Reseller margin in pesewas; below-base sales never earn a markup credit. */
export function resolveResellerCreditMinor(sellingPriceMinor: number, basePriceMinor: number | null | undefined, commissionBp: number): number {
  const commission = Math.round((sellingPriceMinor * commissionBp) / 10000);
  if (basePriceMinor == null) return commission;
  const margin = sellingPriceMinor - basePriceMinor;
  if (margin > 0) return margin;
  if (margin === 0) return commission;
  return 0;
}

/**
 * Post the reseller and platform sides together inside a caller-owned
 * transaction. Order-backed credits are permitted immediately after verified
 * payment, independently of supplier completion. Existing order rows are inspected by orderId so
 * retries can repair a missing counterpart without duplicating either share.
 */
export async function creditResellerForSaleTx(tx: ProfitTx, input: {
  resellerId: string;
  reference: string;
  sellingPriceMinor: number;
  basePriceMinor?: number | null;
  orderId?: string | null;
}): Promise<CreditResult> {
  if (input.orderId) {
    const order = await tx.internalOrder.findUnique({
      where: { id: input.orderId },
      select: { resellerId: true, paymentStatus: true },
    });
    if (!order || order.resellerId !== input.resellerId || order.paymentStatus !== "payment_verified") {
      return { credited: false, resellerCreditMinor: 0, parentCreditMinor: 0, parentResellerId: null, detail: "order payment is not verified" };
    }
  }

  const reseller = await tx.reseller.findUnique({ where: { id: input.resellerId } });
  if (!reseller) return { credited: false, resellerCreditMinor: 0, parentCreditMinor: 0, parentResellerId: null, detail: "reseller not found" };

  const computedCredit = resolveResellerCreditMinor(input.sellingPriceMinor, input.basePriceMinor ?? null, reseller.commissionBp);
  const parentId = reseller.parentResellerId && reseller.parentResellerId !== reseller.id ? reseller.parentResellerId : null;
  const empty: CreditResult = { credited: false, resellerCreditMinor: computedCredit, parentCreditMinor: 0, parentResellerId: parentId, detail: "nothing to credit" };
  if (computedCredit <= 0) return empty;

  const ownRow = await tx.resellerEarningsLedger.findFirst({
    where: input.orderId
      ? { resellerId: reseller.id, orderId: input.orderId, creditMinor: { gt: 0 } }
      : { resellerId: reseller.id, reference: input.reference, creditMinor: { gt: 0 } },
    orderBy: { createdAt: "asc" },
  });
  const ownPlatform = input.orderId
    ? await tx.platformLedgerEntry.findFirst({
        where: { orderId: input.orderId, entryType: "commission", reference: { not: { startsWith: "override:" } } },
        orderBy: { createdAt: "asc" },
      })
    : await tx.platformLedgerEntry.findFirst({ where: { entryType: "commission", reference: input.reference } });
  const ownCredit = ownRow?.creditMinor ?? (ownPlatform && ownPlatform.amountMinor < 0 ? -ownPlatform.amountMinor : computedCredit);
  const ownReference = ownRow?.reference ?? ownPlatform?.reference ?? input.reference;
  let changed = false;

  if (!ownRow) {
    await tx.resellerEarningsLedger.create({
      data: { resellerId: reseller.id, orderId: input.orderId ?? null, creditMinor: ownCredit, status: "available", reference: ownReference },
    });
    changed = true;
  }
  if (!ownPlatform) {
    await tx.platformLedgerEntry.create({
      data: { orderId: input.orderId ?? null, entryType: "commission", amountMinor: -ownCredit, currency: "GHS", reference: ownReference },
    });
  }

  let parentCredit = 0;
  if (parentId) {
    const parent = await tx.reseller.findUnique({ where: { id: parentId } });
    const parentReference = `override:${input.reference}`;
    const parentRow = input.orderId
      ? await tx.resellerEarningsLedger.findFirst({
          where: { resellerId: parentId, orderId: input.orderId, reference: { startsWith: "override:" }, creditMinor: { gt: 0 } },
          orderBy: { createdAt: "asc" },
        })
      : await tx.resellerEarningsLedger.findFirst({ where: { resellerId: parentId, reference: parentReference, creditMinor: { gt: 0 } } });
    const parentPlatform = input.orderId
      ? await tx.platformLedgerEntry.findFirst({ where: { orderId: input.orderId, entryType: "commission", reference: { startsWith: "override:" } } })
      : await tx.platformLedgerEntry.findFirst({ where: { entryType: "commission", reference: parentReference } });

    if (parentRow || parentPlatform) {
      parentCredit = parentRow?.creditMinor ?? (parentPlatform && parentPlatform.amountMinor < 0 ? -parentPlatform.amountMinor : 0);
      const ref = parentRow?.reference ?? parentPlatform?.reference ?? parentReference;
      if (!parentRow && parentCredit > 0) {
        await tx.resellerEarningsLedger.create({
          data: { resellerId: parentId, orderId: input.orderId ?? null, creditMinor: parentCredit, status: "available", reference: ref },
        });
        changed = true;
      }
      if (!parentPlatform && parentCredit > 0) {
        await tx.platformLedgerEntry.create({
          data: { orderId: input.orderId ?? null, entryType: "commission", amountMinor: -parentCredit, currency: "GHS", reference: ref },
        });
      }
    } else if (parent?.status === "active" && parent.subAgentOverrideBp > 0) {
      parentCredit = Math.round((ownCredit * parent.subAgentOverrideBp) / 10000);
      if (parentCredit > 0) {
        await tx.resellerEarningsLedger.create({
          data: { resellerId: parentId, orderId: input.orderId ?? null, creditMinor: parentCredit, status: "available", reference: parentReference },
        });
        await tx.platformLedgerEntry.create({
          data: { orderId: input.orderId ?? null, entryType: "commission", amountMinor: -parentCredit, currency: "GHS", reference: parentReference },
        });
        changed = true;
      }
    }
  }

  return {
    credited: changed,
    resellerCreditMinor: ownCredit,
    parentCreditMinor: parentCredit,
    parentResellerId: parentId,
    detail: changed
      ? `posted reseller share ${ownCredit} pesewas${parentCredit ? ` and parent override ${parentCredit} pesewas` : ""}`
      : "ledger allocation already exists",
  };
}

/** Serializable wrapper prevents simultaneous webhook/recovery calls from racing
 * into duplicate ledger inserts. Retry transient serialization conflicts. */
export async function creditResellerForSale(input: {
  resellerId: string;
  reference: string;
  sellingPriceMinor: number;
  basePriceMinor?: number | null;
  orderId?: string | null;
}): Promise<CreditResult> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await db.$transaction((tx) => creditResellerForSaleTx(tx, input), { isolationLevel: "Serializable" });
    } catch (error) {
      if (attempt >= 2 || (error as { code?: string })?.code !== "P2034") throw error;
    }
  }
}

/**
 * Available balance includes only verified order credits,
 * plus non-order ledger activity and outstanding withdrawal reservations.
 */
type BalanceReader = Pick<typeof db, "resellerEarningsLedger" | "withdrawalRequest" | "adminPayout" | "internalOrder">;

/** Ledger credits realized from any eligible linked order, including a parent's override on a child order. */
export async function resellerRealizedOrderLedgerRows(resellerId: string, client: BalanceReader = db) {
  const rows = await client.resellerEarningsLedger.findMany({
    where: { resellerId, orderId: { not: null }, status: { in: ["available", "held", "withdrawn"] } },
    select: { orderId: true, creditMinor: true, debitMinor: true, status: true },
  });
  const orderIds = [...new Set(rows.map((row) => row.orderId).filter((id): id is string => Boolean(id)))];
  if (orderIds.length === 0) return [];
  const eligibleOrders = await client.internalOrder.findMany({
    where: { id: { in: orderIds }, paymentStatus: "payment_verified" },
    select: { id: true },
  });
  const eligibleIds = new Set(eligibleOrders.map((order) => order.id));
  return rows.filter((row) => row.orderId && eligibleIds.has(row.orderId));
}

export async function resellerAvailableBalanceMinor(resellerId: string, client: BalanceReader = db): Promise<number> {
  const [orderRows, nonOrderTotals, held, adminHeld] = await Promise.all([
    resellerRealizedOrderLedgerRows(resellerId, client),
    client.resellerEarningsLedger.aggregate({
      where: { resellerId, orderId: null, status: { in: ["available", "held", "withdrawn"] } },
      _sum: { creditMinor: true, debitMinor: true },
    }),
    client.withdrawalRequest.aggregate({ where: { resellerId, status: "pending" }, _sum: { amountMinor: true } }),
    client.adminPayout.aggregate({ where: { resellerId, kind: "reseller", status: { in: ["pending", "processing", "review"] } }, _sum: { amountMinor: true } }),
  ]);
  const orderCredit = orderRows.reduce((sum, row) => sum + row.creditMinor, 0);
  const orderDebit = orderRows.reduce((sum, row) => sum + row.debitMinor, 0);
  const credit = orderCredit + (nonOrderTotals._sum.creditMinor ?? 0);
  const debit = orderDebit + (nonOrderTotals._sum.debitMinor ?? 0);
  const pending = held._sum.amountMinor ?? 0;
  const adminPending = adminHeld._sum.amountMinor ?? 0;
  return credit - debit - pending - adminPending;
}
