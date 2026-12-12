import { db } from "@/lib/db";
import { ok, withAuth } from "@/lib/api";

/** GET /api/admin/audit-logs - privileged action history (section 13.2). */
export const GET = withAuth(async () => {
  const logs = await db.auditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { actor: { select: { email: true } } },
  });
  return ok(
    logs.map((l) => ({
      id: l.id,
      actor: l.actor?.email ?? "system",
      action: l.action,
      entityType: l.entityType,
      entityId: l.entityId,
      oldValue: l.oldValue ? JSON.parse(l.oldValue) : null,
      newValue: l.newValue ? JSON.parse(l.newValue) : null,
      createdAt: l.createdAt,
    }))
  );
}, ["super_admin", "admin"]);
