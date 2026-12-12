import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { getRoutingConfig } from "@/lib/routing";
import { writeAudit } from "@/lib/audit";

/** GET /api/admin/routing - read the active routing configuration. */
export const GET = withAuth(async () => {
  return ok(await getRoutingConfig());
}, ["super_admin", "admin"]);

/** PUT /api/admin/routing - update routing config; creates a new version, audited. */
export const PUT = withAuth(async (req: NextRequest, { user }) => {
  const current = await getRoutingConfig();
  const body = await readJson<{ mode?: string; simpleWeight?: number; fullWeight?: number; minMarginMinor?: number; maxFailureRate?: number; fallbackEnabled?: boolean }>(req);

  const mode = ["weighted", "simple_first", "full_first"].includes(body.mode ?? "") ? body.mode! : current.mode;
  let simpleWeight = current.simpleWeight;
  let fullWeight = current.fullWeight;
  if (typeof body.simpleWeight === "number" && body.simpleWeight >= 0 && body.simpleWeight <= 100) simpleWeight = Math.round(body.simpleWeight);
  if (typeof body.fullWeight === "number" && body.fullWeight >= 0 && body.fullWeight <= 100) fullWeight = Math.round(body.fullWeight);
  if (mode === "weighted" && simpleWeight + fullWeight !== 100) {
    return err("Weighted mode requires simpleWeight + fullWeight = 100");
  }

  const updated = await db.routingConfig.create({
    data: {
      mode,
      simpleWeight,
      fullWeight,
      minMarginMinor:
        typeof body.minMarginMinor === "number" && body.minMarginMinor >= 0 && body.minMarginMinor <= 100000
          ? Math.round(body.minMarginMinor)
          : current.minMarginMinor,
      maxFailureRate:
        typeof body.maxFailureRate === "number" && body.maxFailureRate >= 0 && body.maxFailureRate <= 100
          ? Math.round(body.maxFailureRate)
          : current.maxFailureRate,
      fallbackEnabled: typeof body.fallbackEnabled === "boolean" ? body.fallbackEnabled : current.fallbackEnabled,
      version: current.version + 1,
      updatedBy: user.id,
    },
  });

  await writeAudit({ actorId: user.id, action: "routing.update", entityType: "routing_config", entityId: updated.id, oldValue: current, newValue: updated });
  return ok(updated);
}, ["super_admin"]);
