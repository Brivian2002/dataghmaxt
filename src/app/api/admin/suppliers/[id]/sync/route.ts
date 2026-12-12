import { db } from "@/lib/db";
import { err, ok, withAuth } from "@/lib/api";
import { syncSupplierCatalogue } from "@/lib/catalogue";
import { writeAudit } from "@/lib/audit";

/** POST /api/admin/suppliers/:id/sync - refresh that store's catalogue (audited). */
export const POST = withAuth<{ params: Promise<{ id: string }> }>(async (_req, { params, user }) => {
  const { id } = await params;
  try {
    const result = await syncSupplierCatalogue(id);
    await writeAudit({ actorId: user.id, action: "supplier.catalogue_sync", entityType: "supplier", entityId: id, newValue: result });
    return ok(result);
  } catch (e) {
    return err(e instanceof Error ? e.message : "Sync failed", 502);
  }
}, ["super_admin", "admin"]);
