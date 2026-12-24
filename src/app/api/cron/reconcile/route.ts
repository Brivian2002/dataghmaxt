import { NextRequest } from "next/server";
import { err, ok } from "@/lib/api";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { reconcileOutstandingOrders, fulfilPaidOrder, healthCheckSupplier, snapshotWallet, repairCompletedOrderFinancials, repairMissingResellerProfits } from "@/lib/routing";
import { verifyPendingMainBulkCheckouts, verifyPendingPaystackIntents } from "@/lib/payment-reconciliation";

/**
 * GET|POST /api/cron/reconcile - scheduled ops worker (section 10.3):
 * reconciles unresolved supplier attempts, retries paid orders stuck in
 * dispatch, refreshes health + wallet snapshots, expires stale checkouts.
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
  const paystackVerification = await verifyPendingPaystackIntents();
  const mainBulkVerification = await verifyPendingMainBulkCheckouts();

  // Recover paid orders whose first dispatch was interrupted, plus queued
  // orders whose supplier was temporarily unavailable.
  const stuck = await db.internalOrder.findMany({
    where: { paymentStatus: "payment_verified", supplierStatus: { in: ["none", "dispatch_pending"] } },
    orderBy: { createdAt: "asc" },
    take: 10,
  });
  const retried: string[] = [];
  for (const o of stuck) {
    const claim = await db.fulfilmentClaim.findUnique({ where: { internalOrderId: o.id } });
    if (!claim) {
      const r = await fulfilPaidOrder(o.id);
      retried.push(`${o.publicReference}: ${r.outcome}`);
    }
  }

  const financialRepair = await repairCompletedOrderFinancials(50);
  const missingProfitRepair = await repairMissingResellerProfits(100);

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

  // Verify pending store-handoff checkouts against the store transaction list
  // (payment confirmation + agent profit sharing).
  const { syncStoreTransactions } = await import("@/lib/store-transactions");
  const storeSync = await syncStoreTransactions().catch((e) => ({ ok: false, checked: 0, verified: 0, credited: 0, detail: e instanceof Error ? e.message : "store sync failed" }));

  // Retry paid MashUp orders that were interrupted before or during dispatch.
  const { dispatchMashupOrder } = await import("@/lib/mashup");
  const mashupQueued = await db.mashupOrder.findMany({
    where: { paymentStatus: "payment_verified", upstreamStatus: { in: ["none", "dispatch_pending"] } },
    orderBy: { updatedAt: "asc" },
    take: 10,
  });
  const mashupDispatch: string[] = [];
  for (const m of mashupQueued) {
    const r = await dispatchMashupOrder(m.id).catch(() => ({ dispatched: false, detail: "error" }));
    mashupDispatch.push(`${m.publicReference}: ${r.detail}`);
  }

  return ok({ reconcile, paystackVerification, mainBulkVerification, financialRepair, missingProfitRepair, retried, health, expiredOrders: stale.count, storeSync, mashupDispatch });
}

export const GET = handle;
export const POST = handle;
