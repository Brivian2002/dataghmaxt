import { NextRequest } from "next/server";
import { err, ok } from "@/lib/api";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { reconcileOutstandingOrders, healthCheckSupplier, snapshotWallet } from "@/lib/routing";

/**
 * GET|POST /api/cron/reconcile - scheduled ops worker (section 10.3):
 * reconciles unresolved supplier attempts, refreshes health + wallet snapshots.
 * Protected by CRON_SECRET (Authorization: Bearer <secret> or ?secret=).
 */
async function handle(req: NextRequest) {
  const secret = env.cronSecret;
  if (secret) {
    const header = req.headers.get("authorization")?.replace("Bearer ", "");
    const query = new URL(req.url).searchParams.get("secret");
    if (header !== secret && query !== secret) return err("Unauthorized", 401);
  }

  const reconcile = await reconcileOutstandingOrders(20);
  const suppliers = await db.supplier.findMany({ where: { enabled: true } });
  const health: Array<{ code: string; status: string }> = [];
  for (const s of suppliers) {
    health.push({ code: s.internalCode, status: await healthCheckSupplier(s.id) });
    await snapshotWallet(s.id).catch(() => undefined);
  }

  // Expire unpaid checkouts older than 24h.
  const cutoff = new Date(Date.now() - 24 * 3600 * 1000);
  const stale = await db.internalOrder.updateMany({
    where: { paymentStatus: "awaiting_payment", createdAt: { lt: cutoff } },
    data: { paymentStatus: "abandoned", supplierStatus: "cancelled" },
  });

  return ok({ reconcile, health, expiredOrders: stale.count });
}

export const GET = handle;
export const POST = handle;
