import { NextRequest } from "next/server";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { verifySinglePayment } from "@/lib/store-transactions";

/**
 * POST /api/admin/payments/verify - Verify Transaction button.
 * Looks up the provider reference in the documented DataMart Store API. It
 * confirms payment and triggers profit sharing only with explicit successful
 * payment status, completed order status, and an exact amount match.
 */
export const POST = withAuth(async (req: NextRequest) => {
  const body = await readJson<{ providerReference?: string }>(req);
  const ref = typeof body.providerReference === "string" ? body.providerReference.trim() : "";
  if (!ref) return err("A provider reference is required", 422, "reference_required");
  const result = await verifySinglePayment(ref);
  return ok(result, result.ok ? 200 : 422);
}, ["super_admin", "admin"]);
