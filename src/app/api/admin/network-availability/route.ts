import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { writeAudit } from "@/lib/audit";
import { getNetworkAvailabilityControls } from "@/lib/current-store";
import { isNetworkAvailabilityKey, networkAvailabilityScopeKey } from "@/lib/network-availability";

/** GET /api/admin/network-availability - shared provider and override state. */
export const GET = withAuth(async () => {
  return ok({ networks: await getNetworkAvailabilityControls() });
}, ["super_admin", "admin"]);

/** PUT /api/admin/network-availability - ON forces out of stock; OFF clears the override. */
export const PUT = withAuth(async (req: NextRequest, { user }) => {
  const body = await readJson<{ network?: string; forceOutOfStock?: boolean }>(req);
  const network = String(body.network ?? "").trim().toUpperCase();
  if (!isNetworkAvailabilityKey(network)) return err("Choose a valid network.", 422, "invalid_network");
  if (typeof body.forceOutOfStock !== "boolean") return err("Choose whether to force this network out of stock.", 422, "invalid_availability");

  const scopeKey = networkAvailabilityScopeKey();
  const where = { scopeKey_network: { scopeKey, network } };
  const existing = await db.networkAvailabilityOverride.findUnique({ where });
  if (!body.forceOutOfStock) {
    await db.networkAvailabilityOverride.deleteMany({ where: { scopeKey, network } });
    await writeAudit({ actorId: user.id, action: "network_availability.clear_out_of_stock", entityType: "network_availability", entityId: `${scopeKey}:${network}`, oldValue: existing, newValue: null });
    return ok({ network, forceOutOfStock: false });
  }

  const saved = await db.networkAvailabilityOverride.upsert({
    where,
    update: { forceOutOfStock: true, updatedBy: user.id },
    create: { scopeKey, network, forceOutOfStock: true, updatedBy: user.id },
  });
  await writeAudit({ actorId: user.id, action: "network_availability.force_out_of_stock", entityType: "network_availability", entityId: `${scopeKey}:${network}`, oldValue: existing, newValue: saved });
  return ok({ network, forceOutOfStock: saved.forceOutOfStock });
}, ["super_admin", "admin"]);
