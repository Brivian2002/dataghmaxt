import { ok, withAuth } from "@/lib/api";
import { syncStoreTransactions } from "@/lib/store-transactions";

/**
 * POST /api/admin/orders/sync-store - pull the documented DataMart Store API
 * orders and reconcile only records with explicit payment success, completed
 * order status, and an exact amount match.
 */
export const POST = withAuth(async () => {
  const result = await syncStoreTransactions();
  return ok(result, result.ok ? 200 : 503);
}, ["super_admin", "admin"]);
