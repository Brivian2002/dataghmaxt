import { NextRequest } from "next/server";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { verifySinglePayment } from "@/lib/store-transactions";

/**
 * POST /api/admin/payments/verify - Verify Transaction button.
 * Matches the provider reference against the store's authenticated
 * transaction list (and the developer order-status API as a signal), then
 * confirms payment + delivery and triggers agent profit sharing.
 */
export const POST = withAuth(async (req: NextRequest) => {
  const body = await readJson<{ providerReference?: string }>(req);
  const ref = typeof body.providerReference === "string" ? body.providerReference.trim() : "";
  if (!ref) return err("A provider reference is required", 422, "reference_required");
  const result = await verifySinglePayment(ref);
  return ok(result, result.ok ? 200 : 422);
}, ["super_admin", "admin"]);
