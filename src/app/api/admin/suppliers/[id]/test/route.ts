import { db } from "@/lib/db";
import { err, ok, withAuth } from "@/lib/api";
import { healthCheckSupplier, snapshotWallet } from "@/lib/routing";
import { writeAudit } from "@/lib/audit";

/** POST /api/admin/suppliers/:id/test - test connection + refresh wallet snapshot. */
export const POST = withAuth<{ params: Promise<{ id: string }> }>(async (_req, { params, user }) => {
  const { id } = await params;
  const supplier = await db.supplier.findUnique({ where: { id } });
  if (!supplier) return err("Supplier not found", 404);

  const health = await healthCheckSupplier(id);
  let wallet = null;
  try {
    await snapshotWallet(id);
    const snap = await db.walletSnapshot.findFirst({ where: { supplierId: id }, orderBy: { capturedAt: "desc" } });
    wallet = snap ? { depositMinor: snap.depositMinor, earningsAvailableMinor: snap.earningsAvailableMinor, earningsPendingMinor: snap.earningsPendingMinor, capturedAt: snap.capturedAt } : null;
  } catch {
    wallet = null;
  }

  await writeAudit({ actorId: user.id, action: "supplier.test_connection", entityType: "supplier", entityId: id, newValue: { health } });
  return ok({ healthStatus: health, wallet, storeType: supplier.storeType, displayName: supplier.displayName });
}, ["super_admin", "admin"]);
