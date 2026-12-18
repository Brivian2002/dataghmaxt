import { NextRequest } from "next/server";
import { err, ok } from "@/lib/api";
import { env } from "@/lib/env";
import { dispatchQueuedDataMartWithdrawals, WITHDRAWAL_WINDOW_LABEL } from "@/lib/withdrawal-queue";
import { isDataMartWithdrawalWindowOpen } from "@/lib/datamart-withdrawal-window";

export const maxDuration = 240;

/**
 * GET /api/cron/withdrawals
 * Vercel calls this only on the scheduled production deployment. Require the
 * project CRON_SECRET explicitly; never let a public request trigger payouts.
 */
export async function GET(req: NextRequest) {
  if (!env.cronSecret || req.headers.get("authorization") !== `Bearer ${env.cronSecret}`) {
    return err("Unauthorized", 401, "unauthorized");
  }

  if (!isDataMartWithdrawalWindowOpen()) {
    return ok({ attempted: 0, skipped: "outside_window", window: WITHDRAWAL_WINDOW_LABEL });
  }

  const result = await dispatchQueuedDataMartWithdrawals(10);
  return ok({ ...result, window: WITHDRAWAL_WINDOW_LABEL });
}
