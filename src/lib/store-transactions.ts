/**
 * Store-transaction reconciliation.
 *
 * Checkout handoff sales are collected by the DataGHmart store's own Paystack
 * account, so there is no platform-side gateway webhook for them. The Store API
 * order lookup/list (GET /api/store/v1/orders/:reference or /orders) is matched
 * against the PaymentIntent.providerReference captured at checkout time.
 *
 * Store keys are store-scoped; this check tries the configured SIMPLE-store key
 * slots only and uses the documented X-API-Key auth. A completed delivery status
 * alone is never treated as checkout-payment proof.
 */
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { PAYMENT_STATUS, SUPPLIER_STATUS } from "@/lib/state";
import { creditResellerForSaleTx } from "@/lib/profit";

interface StoreTxnRow {
  reference: string;
  amountMinor: number | null;
  // Only an explicit payment/transaction field is eligible to confirm payment.
  status: string;
  // Generic order status is delivery state, not payment proof.
  orderStatus: string;
  createdAt: string | null;
  raw: Record<string, unknown>;
}

function candidateKeys(): string[] {
  return [
    process.env.DATAMART_SIMPLE_API_KEY2,
    process.env.DATAMART_SIMPLE_API_KEY,
    process.env.DATAMART_API_KEY,
    process.env.DATAMART_DEVELOPER_API_KEY,
  ]
    .map((k) => (k ?? "").trim())
    .filter(Boolean);
}

function candidateBases(): string[] {
  const configured = (process.env.DATAMART_STORE_API_BASE_URL || process.env.DATAMART_API_BASE_URL || "https://api.datamartgh.shop")
    .trim()
    .replace(/\/+$/, "");
  const root = configured.replace(/\/(?:api\/store\/v1|api\/developer|api\/v1|api)$/i, "");
  return [`${root}/api/store/v1`];
}

function asRows(body: unknown): StoreTxnRow[] {
  const root = body as { data?: unknown; transactions?: unknown; orders?: unknown };
  const list =
    (Array.isArray(root?.data) ? root.data : null) ??
    (Array.isArray((root?.data as { orders?: unknown })?.orders) ? (root.data as { orders: unknown[] }).orders : null) ??
    (Array.isArray((root?.data as { transactions?: unknown })?.transactions) ? (root.data as { transactions: unknown[] }).transactions : null) ??
    (Array.isArray((root?.data as { items?: unknown })?.items) ? (root.data as { items: unknown[] }).items : null) ??
    (Array.isArray(root?.orders) ? root.orders : null) ??
    (Array.isArray(root?.transactions) ? root.transactions : null);
  if (!Array.isArray(list)) return [];
  const rows: StoreTxnRow[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const reference = [r.transactionId, r.transaction_id, r.transactionReference, r.transaction_reference, r.paymentReference, r.payment_reference, r.providerReference, r.provider_reference, r.reference, r.orderReference, r.order_reference, r.orderId, r.order_id, r._id, r.id]
      .map((v) => (v == null ? "" : String(v)))
      .find((v) => v.length > 0);
    if (!reference) continue;
    const amountKey = [
      "amountMinor", "amount_minor", "amountPesewas", "amount_pesewas",
      "totalAmountMinor", "total_amount_minor", "priceMinor", "price_minor",
      "amount", "totalAmount", "total_amount", "price", "total",
    ].find((key) => r[key] != null);
    const amountRaw = amountKey ? Number(r[amountKey]) : NaN;
    // Amounts arrive in cedis on store feeds; pesewas when the field name says so.
    const amountMinor = Number.isFinite(amountRaw) && amountRaw > 0 ? Math.round(amountRaw * (/minor|pesewa/i.test(amountKey ?? "") ? 1 : 100)) : null;
    const paymentStatus = r.paymentStatus ?? r.payment_status ?? r.transactionStatus ?? r.transaction_status ?? "";
    const orderStatus = r.orderStatus ?? r.order_status ?? r.status ?? r.state ?? "";
    rows.push({
      reference,
      amountMinor,
      status: String(paymentStatus).toLowerCase().replace(/[\s_-]+/g, ""),
      orderStatus: String(orderStatus).toLowerCase().replace(/[\s_-]+/g, ""),
      createdAt: r.createdAt || r.created_at || r.date ? String(r.createdAt ?? r.created_at ?? r.date) : null,
      raw: r,
    });
  }
  return rows;
}

function isSuccessfulPaymentStatus(status: string): boolean {
  // This value is sourced only from explicit paymentStatus/transactionStatus fields.
  return ["success", "successful", "completed", "paid", "paymentsuccess", "successfulpayment", "paymentverified"].includes(status.replace(/[\s_-]+/g, "").toLowerCase());
}

function isCompletedOrderStatus(status: string): boolean {
  // Store API status describes order/delivery progress; only its documented
  // terminal completed state is eligible to mark this order delivered.
  return status.replace(/[\s_-]+/g, "").toLowerCase() === "completed";
}

/** Pull one page of the store's transactions. Returns null when unavailable. */
export async function fetchStoreTransactions(page = 1, limit = 50): Promise<{ rows: StoreTxnRow[]; source: string } | null> {
  for (const base of candidateBases()) {
    for (const key of candidateKeys()) {
      try {
        const res = await fetch(`${base}/orders?page=${page}&limit=${limit}`, {
          headers: {
            Accept: "application/json",
            "X-API-Key": key,
            ...(process.env.DATAMART_DEVELOPER_API_SECRET ? { "X-API-Secret": process.env.DATAMART_DEVELOPER_API_SECRET } : {}),
            "User-Agent": "DataGHmart/1.0 (+https://dataghmart.vercel.app)",
          },
          signal: AbortSignal.timeout(12000),
        });
        if (!res.ok) continue; // try the next credential/base pair
        const body = (await res.json().catch(() => null)) as unknown;
        const rows = asRows(body);
        return { rows, source: base };
      } catch {
        // network failure - try next candidate
      }
    }
  }
  return null;
}

/** Read one documented Store API order by its transaction/provider reference. */
async function fetchStoreOrder(reference: string, timeoutMs = 12000): Promise<{ row: StoreTxnRow; source: string } | null> {
  const wanted = reference.trim().toLowerCase();
  for (const base of candidateBases()) {
    for (const key of candidateKeys()) {
      try {
        const res = await fetch(`${base}/orders/${encodeURIComponent(reference)}`, {
          headers: {
            Accept: "application/json",
            "X-API-Key": key,
            ...(process.env.DATAMART_DEVELOPER_API_SECRET ? { "X-API-Secret": process.env.DATAMART_DEVELOPER_API_SECRET } : {}),
            "User-Agent": "DataGHmart/1.0 (+https://dataghmart.vercel.app)",
          },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) continue;
        const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
        const root = body ?? {};
        const data = root.data as Record<string, unknown> | undefined;
        const order = (data?.order ?? root.order ?? data ?? root) as Record<string, unknown>;
        const row = asRows({ data: [order] })[0];
        if (!row) continue;
        const refs = [
          row.reference,
          order.transactionId,
          order.transaction_id,
          order.transactionReference,
          order.transaction_reference,
          order.providerReference,
          order.provider_reference,
          order.reference,
          order.orderReference,
          order.order_reference,
        ].map((value) => String(value ?? "").trim().toLowerCase());
        if (!refs.includes(wanted)) continue;
        return { row, source: base };
      } catch {
        // network failure - try the next configured store key
      }
    }
  }
  return null;
}

async function findStoreTransaction(references: string[], maxPages = 5): Promise<StoreTxnRow | null> {
  const wanted = new Set(references.map((value) => value.trim().toLowerCase()).filter(Boolean));
  for (let page = 1; page <= maxPages; page += 1) {
    const result = await fetchStoreTransactions(page, 50);
    if (!result) return null;
    const match = result.rows.find((row) => wanted.has(row.reference.trim().toLowerCase()));
    if (match) return match;
    if (result.rows.length < 50) return null;
  }
  return null;
}

/** Fetch a bounded recent-order window once per bulk sync, not once per intent. */
async function fetchRecentStoreOrders(maxPages = 5): Promise<StoreTxnRow[] | null> {
  const rows: StoreTxnRow[] = [];
  for (let page = 1; page <= maxPages; page += 1) {
    const result = await fetchStoreTransactions(page, 50);
    if (!result) return null;
    rows.push(...result.rows);
    if (result.rows.length < 50) break;
  }
  return rows;
}

async function confirmStorePayment(intent: {
  id: string;
  internalOrderId: string;
  amountMinor: number;
  order: { id: string; publicReference: string; resellerId: string | null; sellingPriceMinor: number; basePriceMinor: number | null; costPriceMinor: number | null };
}): Promise<{ verified: boolean; credited: boolean }> {
  return db.$transaction(async (tx) => {
    const intentClaim = await tx.paymentIntent.updateMany({
      where: { id: intent.id, status: { in: ["created", PAYMENT_STATUS.PAYMENT_PENDING] } },
      data: { status: PAYMENT_STATUS.PAYMENT_VERIFIED, verifiedAt: new Date() },
    });
    if (intentClaim.count === 0) return { verified: false, credited: false };

    const orderClaim = await tx.internalOrder.updateMany({
      where: {
        id: intent.internalOrderId,
        paymentStatus: { in: ["created", PAYMENT_STATUS.AWAITING_PAYMENT, PAYMENT_STATUS.PAYMENT_PENDING] },
      },
      data: {
        paymentStatus: PAYMENT_STATUS.PAYMENT_VERIFIED,
        supplierStatus: SUPPLIER_STATUS.COMPLETED,
        financialsPostedAt: new Date(),
      },
    });
    if (orderClaim.count === 0) throw new Error("Store order is no longer awaiting payment");

    const saleReference = `store-sale:${intent.order.publicReference}`;
    const existingSale = await tx.platformLedgerEntry.findFirst({ where: { orderId: intent.internalOrderId, entryType: "sale" } });
    if (!existingSale) {
      await tx.platformLedgerEntry.create({
        data: { orderId: intent.internalOrderId, entryType: "sale", amountMinor: intent.amountMinor, currency: "GHS", reference: saleReference },
      });
    }

    // Cost is always the checkout snapshot; a later catalogue price change must
    // never rewrite the admin's original margin calculation.
    if (intent.order.costPriceMinor != null && intent.order.costPriceMinor > 0) {
      const existingCost = await tx.platformLedgerEntry.findFirst({ where: { orderId: intent.internalOrderId, entryType: "supplier_cost" } });
      if (!existingCost) {
        await tx.platformLedgerEntry.create({
          data: {
            orderId: intent.internalOrderId,
            entryType: "supplier_cost",
            amountMinor: -intent.order.costPriceMinor,
            currency: "GHS",
            reference: `store-cost:${intent.order.publicReference}`,
          },
        });
      }
    }

    if (!intent.order.resellerId) return { verified: true, credited: false };
    const credit = await creditResellerForSaleTx(tx, {
      resellerId: intent.order.resellerId,
      reference: intent.order.publicReference,
      sellingPriceMinor: intent.order.sellingPriceMinor,
      // Legacy rows without a snapshot keep the configured commission fallback;
      // never substitute today's catalogue price for historical order data.
      basePriceMinor: intent.order.basePriceMinor,
      orderId: intent.order.id,
    });
    return { verified: true, credited: credit.credited };
  });
}

export interface StoreSyncResult {
  ok: boolean;
  checked: number;
  verified: number;
  credited: number;
  detail: string;
}

/** Minimal shape the verification loop needs from a pending PaymentIntent row. */
interface PendingIntentRow {
  id: string;
  internalOrderId: string;
  providerReference: string;
  amountMinor: number;
  order: { id: string; publicReference: string; resellerId: string | null; sellingPriceMinor: number; sku: string; basePriceMinor: number | null; costPriceMinor: number | null };
}

/** Shared verification loop: match each pending intent against the store feed, confirm + credit. */
async function verifyPendingIntents(intents: PendingIntentRow[], rows: StoreTxnRow[], result: StoreSyncResult): Promise<void> {
  for (const intent of intents) {
    result.checked += 1;
    const wanted = new Set([intent.providerReference, intent.order?.publicReference].filter(Boolean).map((reference) => reference.toLowerCase()));
    const txn = rows.find((row) => wanted.has(row.reference.trim().toLowerCase()));
    if (!txn) continue;
    // A completed/delivered order alone is not proof that checkout payment was
    // captured. Require both an explicit payment field and a completed order.
    if (!isSuccessfulPaymentStatus(txn.status) || !isCompletedOrderStatus(txn.orderStatus)) continue;
    if (txn.amountMinor == null) continue;
    if (txn.amountMinor !== intent.amountMinor) {
      await writeAudit({
        action: "store_txn.amount_mismatch",
        entityType: "payment_intent",
        entityId: intent.id,
        newValue: { expected: intent.amountMinor, seen: txn.amountMinor, reference: txn.reference },
      });
      continue;
    }
    const confirmation = await confirmStorePayment(intent);
    if (confirmation.verified) result.verified += 1;
    if (confirmation.credited) result.credited += 1;
    await writeAudit({
      action: "store_txn.verified",
      entityType: "internal_order",
      entityId: intent.order?.id ?? intent.id,
      newValue: { reference: intent.order?.publicReference, storeReference: intent.providerReference },
    });
  }
}

/**
 * Check a small rotating slice of standard main-store checkouts by their exact
 * provider reference. This uses the same direct, server-side Store API lookup as
 * manual Verify, but deliberately excludes reseller orders and avoids an
 * unbounded multi-page feed scan in the admin polling request.
 */
export async function verifyPendingMainStorePayments(maxIntents = 2): Promise<StoreSyncResult> {
  const result: StoreSyncResult = { ok: true, checked: 0, verified: 0, credited: 0, detail: "" };
  const where = {
    provider: "datamart_store",
    status: { in: ["created", PAYMENT_STATUS.PAYMENT_PENDING] },
    order: { resellerId: null },
  };
  const pendingCount = await db.paymentIntent.count({ where });
  if (pendingCount === 0) {
    result.detail = "No pending main-store DataMat checkouts";
    return result;
  }

  const batchSize = Math.max(1, Math.min(5, Math.floor(maxIntents)));
  // A time-bucketed offset rotates the bounded slice across serverless
  // instances, so a permanently pending older checkout cannot starve later ones.
  const window = Math.floor(Date.now() / 30_000);
  const offset = pendingCount > batchSize ? (window * batchSize) % pendingCount : 0;
  const orderBy = [{ createdAt: "asc" as const }, { id: "asc" as const }];
  const firstTake = Math.min(batchSize, pendingCount - offset);
  const intents = await db.paymentIntent.findMany({
    where,
    include: { order: true },
    orderBy,
    skip: offset,
    take: firstTake,
  });
  if (intents.length < batchSize && offset > 0) {
    const wrapped = await db.paymentIntent.findMany({
      where,
      include: { order: true },
      orderBy,
      take: batchSize - intents.length,
    });
    intents.push(...wrapped);
  }

  // Three seconds per configured key keeps the two parallel direct lookups
  // within the existing 20-second admin function budget.
  const directResults = await Promise.all(intents.map((intent: PendingIntentRow) =>
    fetchStoreOrder(intent.providerReference, 3000),
  ));
  const rows = directResults.flatMap((direct, index) => direct
    ? [{ ...direct.row, reference: intents[index].providerReference }]
    : []);
  await verifyPendingIntents(intents, rows, result);
  result.detail = `Checked ${result.checked} of ${pendingCount} pending main-store DataMat checkout(s); verified ${result.verified}. Confirmation requires the direct provider record, explicit payment success, completed delivery, and an exact amount match`;
  return result;
}

/**
 * Verify pending datamart_store payment intents against the store transaction
 * list; a matched + successful transaction confirms payment, marks the order
 * delivered (the store fulfils its own sales) and triggers agent profit
 * sharing (reseller commission + parent override).
 */
export async function syncStoreTransactions(maxIntents = 100): Promise<StoreSyncResult> {
  const result: StoreSyncResult = { ok: false, checked: 0, verified: 0, credited: 0, detail: "" };
  const intents = await db.paymentIntent.findMany({
    where: { provider: "datamart_store", status: { in: ["created", "payment_pending"] } },
    include: { order: true },
    orderBy: { createdAt: "desc" },
    take: maxIntents,
  });
  if (intents.length === 0) {
    return { ok: true, checked: 0, verified: 0, credited: 0, detail: "No pending store checkouts to verify" };
  }

  const rows = await fetchRecentStoreOrders();
  if (!rows) {
    result.detail = "DataMart Store API orders are not reachable with the configured Simple-store key; check the store-scoped key and API rules";
    return result;
  }
  result.ok = true;
  await verifyPendingIntents(intents, rows, result);
  result.detail = `Checked ${result.checked} pending checkout(s); verified ${result.verified}. Reconciliation requires explicit payment status, completed order status, and an exact amount match`;
  return result;
}

/**
 * Per-reseller in-process throttle: reseller pages trigger this on every view,
 * so a browsing session must not hammer the store API more than once per
 * 45 seconds (and never at all when the agent has nothing pending).
 */
const scopedSyncAt = new Map<string, number>();
const SCOPED_SYNC_THROTTLE_MS = 45_000;

/**
 * Live verification scoped to ONE reseller's pending store checkouts. Called
 * from the reseller dashboard/earnings/withdraw/orders pages so the numbers a
 * reseller sees reflect payments the store collected moments ago - no waiting
 * for the daily cron or the admin sync button.
 */
export async function syncStoreTransactionsForReseller(resellerId: string, opts?: { force?: boolean }): Promise<StoreSyncResult> {
  const result: StoreSyncResult = { ok: true, checked: 0, verified: 0, credited: 0, detail: "" };
  try {
    const last = scopedSyncAt.get(resellerId) ?? 0;
    if (!opts?.force && Date.now() - last < SCOPED_SYNC_THROTTLE_MS) {
      result.detail = "Synced moments ago - showing current numbers";
      return result;
    }
    scopedSyncAt.set(resellerId, Date.now());

    const intents = await db.paymentIntent.findMany({
      where: { provider: "datamart_store", status: { in: ["created", "payment_pending"] }, order: { resellerId } },
      include: { order: true },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    if (intents.length === 0) {
      result.detail = "No pending store checkouts for this agent";
      return result;
    }

    const rows = await fetchRecentStoreOrders();
    if (!rows) {
      result.ok = false;
      result.detail = "DataMart Store API orders are not reachable with the configured Simple-store key - numbers shown may lag";
      return result;
    }
    await verifyPendingIntents(intents, rows, result);
    result.detail = `Live check verified ${result.verified}/${result.checked} pending checkout(s); explicit payment and completed order status are required`;
    return result;
  } catch (e) {
    return { ok: false, checked: 0, verified: 0, credited: 0, detail: e instanceof Error ? e.message : "reseller store sync failed" };
  }
}

/**
 * Verify ONE payment intent (Verify Transaction button): store transaction
 * match first, then the developer order-status API as a fallback signal.
 */
export async function verifySinglePayment(providerReference: string): Promise<StoreSyncResult> {
  const intent = await db.paymentIntent.findUnique({ where: { providerReference }, include: { order: true } });
  if (!intent) return { ok: false, checked: 0, verified: 0, credited: 0, detail: "Payment intent not found" };
  if (intent.status === "payment_verified") {
    return { ok: true, checked: 1, verified: 0, credited: 0, detail: "Already verified" };
  }

  if (intent.provider === "paystack") {
    try {
      const { getPaymentAdapter, confirmPaymentSuccess, markPaymentFailed } = await import("@/lib/payments");
      const verified = await getPaymentAdapter("paystack").verify(intent.providerReference);
      if (verified.status === "payment_verified") {
        const result = await confirmPaymentSuccess(intent.id, { amountMinor: verified.amountMinor, currency: verified.currency, gatewayFeeMinor: verified.feeMinor });
        if (result.mismatch) return { ok: false, checked: 1, verified: 0, credited: 0, detail: "Paystack reports success but the amount or currency does not match this order; held for review" };
        return { ok: true, checked: 1, verified: result.alreadyVerified ? 0 : 1, credited: 0, detail: result.alreadyVerified ? "Already verified" : "Paystack transaction verified; fulfilment started" };
      }
      if (verified.status === "payment_failed") {
        await markPaymentFailed(intent.id);
        return { ok: true, checked: 1, verified: 0, credited: 0, detail: "Paystack reports this transaction as failed" };
      }
      return { ok: true, checked: 1, verified: 0, credited: 0, detail: "Paystack transaction is still pending; no payment was marked verified" };
    } catch (error) {
      return { ok: false, checked: 1, verified: 0, credited: 0, detail: error instanceof Error ? error.message : "Paystack verification failed" };
    }
  }

  const direct = await fetchStoreOrder(intent.providerReference);
  if (direct) {
    const { row } = direct;
    if (!isSuccessfulPaymentStatus(row.status) || !isCompletedOrderStatus(row.orderStatus)) {
      return {
        ok: true,
        checked: 1,
        verified: 0,
        credited: 0,
        detail: `DataMart order lookup succeeded (order status: ${row.orderStatus || "not provided"}; explicit payment status: ${row.status || "not provided"}), but both payment and delivery are not confirmed; no changes made`,
      };
    }
    if (row.amountMinor == null || row.amountMinor !== intent.amountMinor) {
      return {
        ok: false,
        checked: 1,
        verified: 0,
        credited: 0,
        detail: row.amountMinor == null ? "DataMart order lookup did not include an amount; held for review" : `Amount mismatch (expected ${intent.amountMinor}, DataMart shows ${row.amountMinor}) - held for review`,
      };
    }
    const confirmation = await confirmStorePayment(intent);
    return { ok: true, checked: 1, verified: confirmation.verified ? 1 : 0, credited: confirmation.credited ? 1 : 0, detail: "Verified against the documented DataMart Store API order: explicit payment status, completed order, and exact amount match" };
  }

  const page1 = await fetchStoreTransactions(1, 50);
  if (page1) {
    const txn = await findStoreTransaction([intent.providerReference, intent.order.publicReference]);
    if (txn && isSuccessfulPaymentStatus(txn.status) && isCompletedOrderStatus(txn.orderStatus)) {
      if (txn.amountMinor != null && txn.amountMinor === intent.amountMinor) {
        const confirmation = await confirmStorePayment(intent);
        return { ok: true, checked: 1, verified: confirmation.verified ? 1 : 0, credited: confirmation.credited ? 1 : 0, detail: "Verified against the documented DataMart Store API order: explicit payment status, completed order, and exact amount match" };
      }
      return { ok: false, checked: 1, verified: 0, credited: 0, detail: txn.amountMinor == null ? "DataMart order lookup did not include an amount; held for review" : `Amount mismatch (expected ${intent.amountMinor}, DataMart shows ${txn.amountMinor}) - held for review` };
    }
  }

  // Developer API fallback: the store's own orders may be visible by reference.
  const { developerOrderStatus } = await import("@/lib/datamart");
  const status = await developerOrderStatus(intent.providerReference);
  if (status.ok && status.data && ["completed", "processing"].includes(String(status.data.orderStatus ?? ""))) {
    return { ok: true, checked: 1, verified: 0, credited: 0, detail: `Upstream reports delivery status ${status.data.orderStatus}; this does not confirm checkout payment, so no changes made` };
  }

  return { ok: false, checked: 1, verified: 0, credited: 0, detail: page1 ? "Order not found in the documented DataMart Store API; try again after payment completes" : "DataMart Store API orders are not reachable with the configured Simple-store key" };
}
