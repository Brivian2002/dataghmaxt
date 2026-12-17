/**
 * Store-transaction reconciliation.
 *
 * Checkout handoff sales are collected by the DataGHmart store's own Paystack
 * account, so there is no platform-side gateway webhook for them. The honest
 * verification path is the store's authenticated transaction list
 * (GET /agent-stores/stores/{slug}/transactions, Bearer key) - matched against
 * the PaymentIntent.providerReference we captured at checkout time.
 *
 * Every configured store key joins the candidate list (the SIMPLE and FULL
 * keys and the second SIMPLE key are all accepted; the store API base honours
 * DATAMART_API_BASE_URL2 before DATAMART_API_BASE_URL). A 401/404 degrades to
 * ok:false with a clear note - never invented data.
 */
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit";
import { PAYMENT_STATUS, SUPPLIER_STATUS } from "@/lib/state";

interface StoreTxnRow {
  reference: string;
  amountMinor: number | null;
  status: string;
  createdAt: string | null;
  raw: Record<string, unknown>;
}

function candidateKeys(): string[] {
  return [
    process.env.DATAMART_SIMPLE_API_KEY2,
    process.env.DATAMART_SIMPLE_API_KEY,
    process.env.DATAMART_FULL_API_KEY,
    process.env.DATAMART_DEVELOPER_API_KEY,
  ]
    .map((k) => (k ?? "").trim())
    .filter(Boolean);
}

function candidateBases(): string[] {
  const bases = [process.env.DATAMART_API_BASE_URL2, process.env.DATAMART_API_BASE_URL, "https://api.datamartgh.shop/api/v1"]
    .map((b) => (b ?? "").trim().replace(/\/$/, ""))
    .filter(Boolean);
  return [...new Set(bases)];
}

function asRows(body: unknown): StoreTxnRow[] {
  const root = body as { data?: unknown; transactions?: unknown };
  const list =
    (Array.isArray(root?.data) ? root.data : null) ??
    (Array.isArray((root?.data as { transactions?: unknown })?.transactions) ? (root.data as { transactions: unknown[] }).transactions : null) ??
    (Array.isArray(root?.transactions) ? root.transactions : null);
  if (!Array.isArray(list)) return [];
  const rows: StoreTxnRow[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const reference = [r.transactionId, r.transaction_id, r.transactionReference, r.transaction_reference, r.paymentReference, r.payment_reference, r.reference, r.orderReference, r.order_reference, r.orderId, r.order_id, r._id, r.id]
      .map((v) => (v == null ? "" : String(v)))
      .find((v) => v.length > 0);
    if (!reference) continue;
    const amountKey = Object.keys(r).find((key) => /amount|price|total/i.test(key)) ?? "amount";
    const amountRaw = Number(r[amountKey] ?? r.amount ?? r.totalAmount ?? r.total_amount ?? r.price ?? NaN);
    // Amounts arrive in cedis on store feeds; pesewas when the field name says so.
    const amountMinor = Number.isFinite(amountRaw) && amountRaw > 0 ? Math.round(amountRaw * (/minor|pesewa/i.test(Object.keys(r).join()) ? 1 : 100)) : null;
    rows.push({
      reference,
      amountMinor,
      status: String(r.status ?? r.transactionStatus ?? r.transaction_status ?? r.paymentStatus ?? r.payment_status ?? r.orderStatus ?? r.order_status ?? r.state ?? "").toLowerCase().replace(/[\s_-]+/g, ""),
      createdAt: r.createdAt || r.created_at || r.date ? String(r.createdAt ?? r.created_at ?? r.date) : null,
      raw: r,
    });
  }
  return rows;
}

function isSuccessfulStatus(status: string): boolean {
  return ["success", "successful", "completed", "paid", "delivered", "paymentsuccess", "successfulpayment"].includes(status.replace(/[\s_-]+/g, "").toLowerCase());
}

/** Pull one page of the store's transactions. Returns null when unavailable. */
export async function fetchStoreTransactions(page = 1, limit = 50): Promise<{ rows: StoreTxnRow[]; source: string } | null> {
  const slug = (process.env.DATAMART_PUBLIC_STORE_SLUG ?? "brivian-ltd").trim();
  for (const base of candidateBases()) {
    for (const key of candidateKeys()) {
      try {
        const res = await fetch(`${base}/agent-stores/stores/${encodeURIComponent(slug)}/transactions?page=${page}&limit=${limit}`, {
          headers: { Accept: "application/json", Authorization: `Bearer ${key}`, "User-Agent": "DataGHmart/1.0 (+https://dataghmart.vercel.app)" },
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

async function findStoreTransaction(references: string[], maxPages = 5): Promise<StoreTxnRow | null> {
  const wanted = new Set(references.map((value) => value.trim().toLowerCase()).filter(Boolean));
  for (let page = 1; page <= maxPages; page += 1) {
    const result = await fetchStoreTransactions(page, 100);
    if (!result) return null;
    const match = result.rows.find((row) => wanted.has(row.reference.trim().toLowerCase()));
    if (match) return match;
    if (result.rows.length < 100) return null;
  }
  return null;
}

async function confirmStorePayment(intent: {
  id: string;
  internalOrderId: string;
  amountMinor: number;
  order: { id: string; publicReference: string; resellerId: string | null; sellingPriceMinor: number; sku: string; basePriceMinor: number | null; costPriceMinor: number | null };
}): Promise<{ verified: boolean; credited: boolean }> {
  const updated = await db.paymentIntent.updateMany({
    where: { id: intent.id, status: { not: "payment_verified" } },
    data: { status: "payment_verified", verifiedAt: new Date() },
  });
  if (updated.count === 0) return { verified: false, credited: false };

  await db.internalOrder.update({
    where: { id: intent.internalOrderId },
    data: { paymentStatus: PAYMENT_STATUS.PAYMENT_VERIFIED, supplierStatus: SUPPLIER_STATUS.COMPLETED },
  });

  const saleReference = `store-sale:${intent.order.publicReference}`;
  const existingSale = await db.platformLedgerEntry.findFirst({ where: { entryType: "sale", reference: saleReference } });
  if (!existingSale) await db.platformLedgerEntry.create({ data: { orderId: intent.internalOrderId, entryType: "sale", amountMinor: intent.amountMinor, currency: "GHS", reference: saleReference } });

  // Upstream cost of the store-fulfilled bundle, snapshotted at checkout - the
  // admin's margin on this sale is base - cost (recorded once, idempotent).
  if (intent.order.costPriceMinor != null && intent.order.costPriceMinor > 0) {
    const costReference = `store-cost:${intent.order.publicReference}`;
    const existingCost = await db.platformLedgerEntry.findFirst({ where: { entryType: "supplier_cost", reference: costReference } });
    if (!existingCost) {
      await db.platformLedgerEntry.create({
        data: { orderId: intent.internalOrderId, entryType: "supplier_cost", amountMinor: -intent.order.costPriceMinor, currency: "GHS", reference: costReference },
      });
    }
  }

  if (!intent.order.resellerId) return { verified: true, credited: false };
  // Reseller profit = their markup over the admin's price, snapshotted at
  // checkout; base-priced referral sales fall back to the configured commission.
  const { creditResellerForSale } = await import("@/lib/profit");
  const credit = await creditResellerForSale({
    resellerId: intent.order.resellerId,
    reference: intent.order.publicReference,
    sellingPriceMinor: intent.order.sellingPriceMinor,
    basePriceMinor: intent.order.basePriceMinor ?? (await db.product.findUnique({ where: { sku: intent.order.sku }, select: { sellingPriceMinor: true } }))?.sellingPriceMinor ?? null,
    orderId: intent.order.id,
  });
  return { verified: true, credited: credit.credited };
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
async function verifyPendingIntents(intents: PendingIntentRow[], result: StoreSyncResult): Promise<void> {
  for (const intent of intents) {
    result.checked += 1;
    const txn = await findStoreTransaction([intent.providerReference, intent.order?.publicReference].filter(Boolean) as string[]);
    if (!txn) continue;
    if (!isSuccessfulStatus(txn.status)) continue;
    if (txn.amountMinor != null && txn.amountMinor !== intent.amountMinor) {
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

  const page1 = await fetchStoreTransactions(1, 100);
  if (!page1) {
    result.detail = "Store transaction list is not reachable with the configured keys (set DATAMART_SIMPLE_API_KEY2 / DATAMART_SIMPLE_API_KEY with the store API base)";
    return result;
  }
  result.ok = true;
  await verifyPendingIntents(intents, result);
  result.detail = `Matched ${result.verified}/${result.checked} pending checkout(s) against the store transaction list`;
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

    const page1 = await fetchStoreTransactions(1, 100);
    if (!page1) {
      result.ok = false;
      result.detail = "Store transaction list is not reachable with the configured keys - numbers shown may lag";
      return result;
    }
    await verifyPendingIntents(intents, result);
    result.detail = `Live check matched ${result.verified}/${result.checked} pending checkout(s)`;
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
      const { getPaymentAdapter, confirmPaymentSuccess } = await import("@/lib/payments");
      const verified = await getPaymentAdapter("paystack").verify(intent.providerReference);
      if (verified.status === "payment_verified") {
        const result = await confirmPaymentSuccess(intent.id, { amountMinor: verified.amountMinor, currency: verified.currency });
        if (result.mismatch) return { ok: false, checked: 1, verified: 0, credited: 0, detail: "Paystack reports success but the amount or currency does not match this order; held for review" };
        return { ok: true, checked: 1, verified: result.alreadyVerified ? 0 : 1, credited: 0, detail: result.alreadyVerified ? "Already verified" : "Paystack transaction verified; fulfilment started" };
      }
      if (verified.status === "payment_failed") {
        await db.paymentIntent.updateMany({ where: { id: intent.id, status: { not: "payment_verified" } }, data: { status: "payment_failed" } });
        await db.internalOrder.updateMany({ where: { id: intent.internalOrderId, paymentStatus: { not: "payment_verified" } }, data: { paymentStatus: "payment_failed" } });
        return { ok: true, checked: 1, verified: 0, credited: 0, detail: "Paystack reports this transaction as failed" };
      }
      return { ok: true, checked: 1, verified: 0, credited: 0, detail: "Paystack transaction is still pending; no payment was marked verified" };
    } catch (error) {
      return { ok: false, checked: 1, verified: 0, credited: 0, detail: error instanceof Error ? error.message : "Paystack verification failed" };
    }
  }

  const page1 = await fetchStoreTransactions(1, 100);
  if (page1) {
    const txn = await findStoreTransaction([intent.providerReference, intent.order.publicReference]);
    if (txn && isSuccessfulStatus(txn.status)) {
      if (txn.amountMinor == null || txn.amountMinor === intent.amountMinor) {
        const confirmation = await confirmStorePayment(intent);
        return { ok: true, checked: 1, verified: confirmation.verified ? 1 : 0, credited: confirmation.credited ? 1 : 0, detail: "Verified against the authenticated store transaction list" };
      }
      return { ok: false, checked: 1, verified: 0, credited: 0, detail: `Amount mismatch (expected ${intent.amountMinor}, store shows ${txn.amountMinor}) - held for review` };
    }
  }

  // Developer API fallback: the store's own orders may be visible by reference.
  const { developerOrderStatus } = await import("@/lib/datamart");
  const status = await developerOrderStatus(intent.providerReference);
  if (status.ok && status.data && ["completed", "processing"].includes(String(status.data.orderStatus ?? ""))) {
    return { ok: true, checked: 1, verified: 0, credited: 0, detail: `Upstream reports the order as ${status.data.orderStatus}; payment confirmation still needs the store transaction list` };
  }

  return { ok: false, checked: 1, verified: 0, credited: 0, detail: page1 ? "Not found in the recent store transactions - try again after payment completes" : "Store transaction list is not reachable with the configured keys" };
}
