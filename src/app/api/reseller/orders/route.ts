import { db } from "@/lib/db";
import { err, ok, withAuth } from "@/lib/api";
import { requireResellerProfile, resellerForbidden } from "@/lib/reseller";
import { maskPhone } from "@/lib/phone";

/** GET /api/reseller/orders - only orders placed by the reseller's own customers. */
export const GET = withAuth(async (_req, { user }) => {
  const reseller = await requireResellerProfile(user);
  if (!reseller) return resellerForbidden();

  const orders = await db.internalOrder.findMany({
    where: { resellerId: reseller.id },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { customer: { select: { normalizedPhone: true } } },
  });

  return ok(
    orders.map((o) => ({
      reference: o.publicReference,
      sku: o.sku,
      network: o.network,
      capacityGb: o.capacityGb,
      amountMinor: o.sellingPriceMinor,
      paymentStatus: o.paymentStatus,
      supplierStatus: o.supplierStatus,
      customer: maskPhone(o.customer.normalizedPhone),
      createdAt: o.createdAt,
    }))
  );
}, ["reseller"]);
