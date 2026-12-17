/**
 * Financial transparency helpers - every cedi accounted for (user requirement 4/5).
 *
 * The platform ledger is double-entry style per order:
 *   sale          +customer payment
 *   supplier_cost -upstream cost (what the fulfilment store/supplier charges)
 *   gateway_fee   -Paystack fee estimate (platform-Paystack orders only)
 *   commission    -reseller profit (+ parent override), 0 for direct admin-store sales
 * The admin's profit is the net of these rows - never stored twice, always derivable.
 */
import { db } from "@/lib/db";

export interface OrderMoney {
  /** Customer payment actually recorded in the ledger (0 when not yet verified). */
  saleMinor: number;
  /** Upstream cost recorded for this order (null = not known/not yet recorded). */
  costMinor: number | null;
  /** Gateway fee estimate recorded (platform-Paystack orders). */
  gatewayFeeMinor: number;
  /** Reseller profit recorded (commission + parent override ledger rows). */
  resellerProfitMinor: number;
  /** Admin profit = sale - cost - gateway fee - reseller profit. */
  adminProfitMinor: number;
  /** True when the sale row exists (payment verified). */
  verified: boolean;
}

/** What the customer paid / who sold it, independent of ledger state. */
export interface OrderSnapshot {
  sellingPriceMinor: number;
  basePriceMinor: number | null;
  costPriceMinor: number | null;
}

/** Compute the financial breakdown for one order from its ledger rows. */
export function computeOrderMoney(snapshot: OrderSnapshot, entries: Array<{ entryType: string; amountMinor: number }>): OrderMoney {
  let sale = 0;
  let cost = 0;
  let costSeen = false;
  let fee = 0;
  let commission = 0;
  for (const e of entries) {
    switch (e.entryType) {
      case "sale":
        sale += e.amountMinor;
        break;
      case "supplier_cost":
        cost += e.amountMinor;
        costSeen = true;
        break;
      case "gateway_fee":
        fee += e.amountMinor;
        break;
      case "commission":
        commission += e.amountMinor;
        break;
      default:
        break;
    }
  }
  return {
    saleMinor: sale,
    costMinor: costSeen ? Math.abs(cost) : null,
    gatewayFeeMinor: Math.abs(fee),
    resellerProfitMinor: Math.abs(commission),
    adminProfitMinor: sale + cost + fee + commission,
    verified: sale > 0,
  };
}

/** Ledger rows for a set of orders, grouped by orderId. */
export async function ledgerByOrder(orderIds: string[]) {
  if (orderIds.length === 0) return new Map<string, Array<{ entryType: string; amountMinor: number }>>();
  const rows = await db.platformLedgerEntry.findMany({
    where: { orderId: { in: orderIds } },
    select: { orderId: true, entryType: true, amountMinor: true },
  });
  const map = new Map<string, Array<{ entryType: string; amountMinor: number }>>();
  for (const r of rows) {
    if (!r.orderId) continue;
    const list = map.get(r.orderId) ?? [];
    list.push({ entryType: r.entryType, amountMinor: r.amountMinor });
    map.set(r.orderId, list);
  }
  return map;
}

/**
 * The checkout return path for an order: purchases made through a reseller's
 * storefront return to that storefront's own order-status page; purchases on
 * the main admin store return to the platform tracker. This is what Paystack
 * receives as callback_url / return_url (user requirement 1).
 */
export function originCheckoutPath(resellerUsername: string | null | undefined, reference: string): string {
  if (resellerUsername) return `/${encodeURIComponent(resellerUsername)}/orders/${encodeURIComponent(reference)}`;
  return `/orders/${encodeURIComponent(reference)}`;
}
