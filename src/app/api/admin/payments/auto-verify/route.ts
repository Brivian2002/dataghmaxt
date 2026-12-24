import { err, ok, withAuth } from "@/lib/api";
import { verifyPendingPaystackIntents } from "@/lib/payment-reconciliation";
import { repairCompletedOrderFinancials } from "@/lib/routing";
import { verifyPendingMainStorePayments } from "@/lib/store-transactions";

export const dynamic = "force-dynamic";
export const maxDuration = 20;

/** Dashboard-open payment check; the caller polls every 30 seconds while visible. */
export const POST = withAuth(async () => {
  try {
    const [paystackVerification, mainStoreVerification, financialRepair] = await Promise.all([
      verifyPendingPaystackIntents(3),
      verifyPendingMainStorePayments(2),
      repairCompletedOrderFinancials(20),
    ]);
    return ok({ ok: true, paystackVerification, mainStoreVerification, financialRepair });
  } catch {
    return err("Automatic payment verification is temporarily unavailable; pending orders remain eligible for the next check.", 503);
  }
}, ["super_admin", "admin"]);
