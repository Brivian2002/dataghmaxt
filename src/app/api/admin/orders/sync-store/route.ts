import { ok, withAuth } from "@/lib/api";
import { syncStoreTransactions } from "@/lib/store-transactions";

/**
 * POST /api/admin/orders/sync-store - pull the store's authenticated
 * transaction list and reconcile pending handoff checkouts (payment +
 * delivery + agent profit sharing).
 */
export const POST = withAuth(async () => {
  const result = await syncStoreTransactions();
  return ok(result, result.ok ? 200 : 503);
}, ["super_admin", "admin"]);
