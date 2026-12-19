import { db } from "@/lib/db";
import { err, ok, withAuth } from "@/lib/api";
import { snapshotWallet } from "@/lib/routing";

/** POST /api/admin/wallets/refresh - fetch and save live supplier wallet balances. */
export const POST = withAuth(async () => {
  const suppliers = await db.supplier.findMany({
    where: { enabled: true },
    orderBy: { createdAt: "asc" },
  });
  const results = [];

  for (const supplier of suppliers) {
    try {
      await snapshotWallet(supplier.id);
      const snapshot = await db.walletSnapshot.findFirst({
        where: { supplierId: supplier.id },
        orderBy: { capturedAt: "desc" },
      });
      if (!snapshot) throw new Error("Supplier balance snapshot was not saved");
      results.push({
        supplierId: supplier.id,
        ok: true,
        snapshot: {
          id: snapshot.id,
          depositMinor: snapshot.depositMinor,
          earningsAvailableMinor: snapshot.earningsAvailableMinor,
          earningsPendingMinor: snapshot.earningsPendingMinor,
          capturedAt: snapshot.capturedAt.toISOString(),
        },
      });
    } catch (error) {
      console.error(`[admin-wallet-refresh] ${supplier.internalCode}:`, error instanceof Error ? error.message : error);
      results.push({
        supplierId: supplier.id,
        ok: false,
        error: "Could not fetch a live balance from this supplier. Previous balance is retained.",
      });
    }
  }

  if (suppliers.length === 0) return err("No enabled suppliers are configured.", 503, "no_enabled_suppliers");
  return ok({ results, checkedAt: new Date().toISOString() });
}, ["super_admin", "admin"]);
