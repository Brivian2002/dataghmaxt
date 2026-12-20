import { db } from "@/lib/db";
import { err, ok, withAuth } from "@/lib/api";
import { getAdapterFor } from "@/lib/suppliers";
import { repairCompletedOrderFinancials, repairMissingResellerProfits } from "@/lib/routing";
import { syncStoreTransactions } from "@/lib/store-transactions";
import { verifyPendingPaystackIntents } from "@/lib/payment-reconciliation";

/** Live agent-store earnings; deliberately excludes the prepaid supplier deposit balance. */
export const GET = withAuth(async () => {
  const supplier = await db.supplier.findUnique({ where: { internalCode: "datamart_simple" } });
  if (!supplier) return err("DataMart agent store is not configured", 503, "agent_store_unavailable");
  try {
    const balance = await getAdapterFor(supplier).getWalletBalance();
    return ok({
      checkedAt: new Date().toISOString(),
      storeName: supplier.displayName,
      availableMinor: balance.earningsAvailableMinor,
      pendingMinor: balance.earningsPendingMinor,
    });
  } catch {
    return err("Could not read the DataMart agent earnings balance. Check the configured store API connection.", 502, "agent_balance_unavailable");
  }
}, ["super_admin", "admin"]);

/** POST /api/admin/agent-earnings - system-wide payment/profit recovery. */
export const POST = withAuth(async (_req) => {
  const paystackVerification = await verifyPendingPaystackIntents(25);
  const storeSync = await syncStoreTransactions().catch((error) => ({ ok: false, checked: 0, verified: 0, credited: 0, detail: error instanceof Error ? error.message : "store sync failed" }));
  const financialRepair = await repairCompletedOrderFinancials(100);
  const missingProfitRepair = await repairMissingResellerProfits(100);
  return ok({ paystackVerification, storeSync, financialRepair, missingProfitRepair });
}, ["super_admin", "admin"]);
