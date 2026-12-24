import { ok, withAuth } from "@/lib/api";
import { verifyPendingPaystackBulkCheckouts, verifyPendingPaystackIntents } from "@/lib/payment-reconciliation";
import { syncStoreTransactions } from "@/lib/store-transactions";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** POST /api/admin/payments/sync - manually sync DataMart store and Paystack payments together. */
export const POST = withAuth(async () => {
  const [storeSync, paystackIntents, paystackBulk] = await Promise.all([
    syncStoreTransactions().catch(() => ({ ok: false, checked: 0, verified: 0, credited: 0, detail: "DataMart store transaction sync failed; retry shortly." })),
    verifyPendingPaystackIntents(9).catch(() => ({ checked: 0, verified: 0, failed: 0, pending: 0, mismatched: 0, errors: 1 })),
    verifyPendingPaystackBulkCheckouts(5).catch(() => ({ checked: 0, verified: 0, failed: 0, pending: 0, mismatched: 0, errors: 1 })),
  ]);

  const paystackVerification = {
    checked: paystackIntents.checked + paystackBulk.checked,
    verified: paystackIntents.verified + paystackBulk.verified,
    failed: paystackIntents.failed + paystackBulk.failed,
    pending: paystackIntents.pending + paystackBulk.pending,
    mismatched: paystackIntents.mismatched + paystackBulk.mismatched,
    errors: paystackIntents.errors + paystackBulk.errors,
  };
  const detail = `${storeSync.detail || `DataMart store sync checked ${storeSync.checked} transaction(s)`}. Paystack: ${paystackVerification.checked} checked, ${paystackVerification.verified} verified, ${paystackVerification.pending} pending, ${paystackVerification.failed} failed, ${paystackVerification.mismatched} mismatched, ${paystackVerification.errors} errors.`;

  return ok({ storeSync, paystackIntents, paystackBulk, paystackVerification, detail });
}, ["super_admin", "admin"]);
