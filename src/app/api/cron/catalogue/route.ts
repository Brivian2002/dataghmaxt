import { NextRequest } from "next/server";
import { err, ok } from "@/lib/api";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { syncSupplierCatalogue } from "@/lib/catalogue";

/**
 * Daily read/update-only supplier catalogue refresh. It updates supplier offer
 * costs and availability; it does not move money or change supplier controls.
 */
export async function GET(req: NextRequest) {
  if (!env.cronSecret || req.headers.get("authorization") !== `Bearer ${env.cronSecret}`) {
    return err("Unauthorized", 401, "unauthorized");
  }

  const suppliers = await db.supplier.findMany({ where: { enabled: true }, select: { id: true, internalCode: true } });
  const results = [];
  for (const supplier of suppliers) {
    try {
      const result = await syncSupplierCatalogue(supplier.id);
      results.push({ code: supplier.internalCode, ok: true, ...result });
    } catch (error) {
      results.push({ code: supplier.internalCode, ok: false, error: error instanceof Error ? error.message : "Catalogue sync failed" });
    }
  }
  return ok({ checked: suppliers.length, failed: results.filter((result) => !result.ok).length, results });
}
