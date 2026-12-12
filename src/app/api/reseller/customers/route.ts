import { db } from "@/lib/db";
import { err, ok, withAuth } from "@/lib/api";
import { requireResellerProfile, resellerForbidden } from "@/lib/reseller";
import { maskPhone } from "@/lib/phone";

/** GET /api/reseller/customers - only customers acquired by this reseller. */
export const GET = withAuth(async (_req, { user }) => {
  const reseller = await requireResellerProfile(user);
  if (!reseller) return resellerForbidden();

  const customers = await db.customer.findMany({
    where: { resellerId: reseller.id },
    orderBy: { createdAt: "desc" },
    include: { orders: { select: { sellingPriceMinor: true, paymentStatus: true } } },
  });

  return ok(
    customers.map((c) => ({
      phone: maskPhone(c.normalizedPhone),
      status: c.status,
      createdAt: c.createdAt,
      orders: c.orders.length,
      paidOrders: c.orders.filter((o) => o.paymentStatus === "payment_verified" || o.paymentStatus === "refunded").length,
    }))
  );
}, ["reseller"]);
