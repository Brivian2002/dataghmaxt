import { ok } from "@/lib/api";
import { db } from "@/lib/db";

/**
 * GET /api/deploy-info - tiny public health/marker endpoint.
 * Returns the deployed commit SHA (Vercel injects VERCEL_GIT_COMMIT_SHA) and a
 * live database probe (catalogue size). No secrets, no user data - used to
 * verify that a deployment actually shipped and the database is reachable.
 */
export async function GET() {
  const payload = {
    service: "dataghmart",
    commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
    branch: process.env.VERCEL_GIT_COMMIT_REF ?? null,
    region: process.env.VERCEL_REGION ?? null,
  };

  try {
    const products = await db.product.count();
    return ok({ ...payload, database: "ok", products });
  } catch (e) {
    console.error("[api] deploy-info db probe failed:", e instanceof Error ? e.message : e);
    return ok({ ...payload, database: "error" });
  }
}
