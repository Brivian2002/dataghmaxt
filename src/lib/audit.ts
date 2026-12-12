import { db } from "@/lib/db";

export interface AuditInput {
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  oldValue?: unknown;
  newValue?: unknown;
}

/** Persist a privileged-action audit record (section 13.2). Values are stringified. */
export async function writeAudit(input: AuditInput): Promise<void> {
  const safe = (v: unknown) =>
    v === undefined || v === null ? null : typeof v === "string" ? v.slice(0, 4000) : JSON.stringify(v);
  try {
    await db.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        oldValue: safe(input.oldValue),
        newValue: safe(input.newValue),
      },
    });
  } catch (e) {
    console.error("[audit] failed to write audit log:", e instanceof Error ? e.message : e);
  }
}
