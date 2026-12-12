import { db } from "@/lib/db";
import { ok, withAuth } from "@/lib/api";
import { env } from "@/lib/env";

/** GET /api/admin/suppliers - supplier registry with latest wallet snapshot. */
export const GET = withAuth(async () => {
  const suppliers = await db.supplier.findMany({ orderBy: { createdAt: "asc" } });
  const result = [];
  for (const s of suppliers) {
    const snapshot = await db.walletSnapshot.findFirst({ where: { supplierId: s.id }, orderBy: { capturedAt: "desc" } });
    const [assigned, orders, failedRecent] = await Promise.all([
      db.customerSupplierAssignment.count({ where: { supplierId: s.id } }),
      db.internalOrder.count({ where: { actualSupplierId: s.id } }),
      db.supplierOrderAttempt.count({
        where: { supplierId: s.id, status: { in: ["failed", "ambiguous"] }, submittedAt: { gte: new Date(Date.now() - 24 * 3600 * 1000) } },
      }),
    ]);
    result.push({
      id: s.id,
      internalCode: s.internalCode,
      displayName: s.displayName,
      storeType: s.storeType,
      enabled: s.enabled,
      apiKeyRef: s.apiKeyRef,
      weight: s.weight,
      priority: s.priority,
      healthStatus: s.healthStatus,
      lastHealthyAt: s.lastHealthyAt,
      mode: env.supplierMode,
      wallet: snapshot
        ? { depositMinor: snapshot.depositMinor, earningsAvailableMinor: snapshot.earningsAvailableMinor, earningsPendingMinor: snapshot.earningsPendingMinor, capturedAt: snapshot.capturedAt }
        : null,
      assignedCustomers: assigned,
      orders: orders,
      recentFailures24h: failedRecent,
    });
  }
  return ok(result);
}, ["super_admin", "admin"]);
