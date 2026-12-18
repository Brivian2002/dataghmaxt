import { NextRequest } from "next/server";
import { err, ok } from "@/lib/api";
import { env } from "@/lib/env";

export const maxDuration = 20;

/**
 * GET /api/cron/withdrawals
 * Retained as a safe no-op for deployments that may still have an older cron
 * invocation in flight. Reseller payouts are now manual-only.
 */
export async function GET(req: NextRequest) {
  if (!env.cronSecret || req.headers.get("authorization") !== `Bearer ${env.cronSecret}`) {
    return err("Unauthorized", 401, "unauthorized");
  }

  return ok({ attempted: 0, skipped: "manual_payouts_only" });
}
