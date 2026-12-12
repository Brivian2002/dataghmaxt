import { db } from "@/lib/db";
import { ok, withAuth } from "@/lib/api";
import { env } from "@/lib/env";

/** GET /api/admin/wallets - per-store wallet snapshots (never summed across stores). */
export const GET = withAuth(async () => {
  const suppliers = await db.supplier.findMany({ orderBy: { createdAt: "asc" } });
  const result = [];
  for (const s of suppliers) {
    const snapshots = await db.walletSnapshot.findMany({
      where: { supplierId: s.id },
      orderBy: { capturedAt: "desc" },
      take: 12,
    });
    result.push({
      supplier: { id: s.id, internalCode: s.internalCode, displayName: s.displayName, storeType: s.storeType },
      mode: env.supplierMode,
      latest: snapshots[0] ?? null,
      history: snapshots.map((w) => ({
        depositMinor: w.depositMinor,
        earningsAvailableMinor: w.earningsAvailableMinor,
        earningsPendingMinor: w.earningsPendingMinor,
        capturedAt: w.capturedAt,
      })),
    });
  }
  return ok(result);
}, ["super_admin", "admin"]);
