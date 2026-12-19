import { db } from "@/lib/db";
import { ok, withAuth } from "@/lib/api";
import { requireResellerProfile, resellerForbidden } from "@/lib/reseller";
import { PAYMENT_STATUS, SUPPLIER_STATUS } from "@/lib/state";
import { refreshPaidOrderStatus } from "@/lib/routing";

/** Refresh supplier status only; this endpoint never verifies payment or dispatches an order. */
export const POST = withAuth(async (_req, { user }) => {
  const reseller = await requireResellerProfile(user);
  if (!reseller) return resellerForbidden();

  const orders = await db.internalOrder.findMany({
    where: {
      resellerId: reseller.id,
      paymentStatus: PAYMENT_STATUS.PAYMENT_VERIFIED,
      supplierStatus: { in: [SUPPLIER_STATUS.DISPATCH_PENDING, SUPPLIER_STATUS.SUPPLIER_PROCESSING] },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { publicReference: true },
  });

  let next = 0;
  let polled = 0;
  let newlyCompleted = 0;
  const workers = Array.from({ length: Math.min(6, orders.length) }, async () => {
    while (next < orders.length) {
      const index = next++;
      const result = await refreshPaidOrderStatus(orders[index].publicReference).catch(() => ({ polled: false, completed: false }));
      if (result.polled) polled += 1;
      if (result.completed) newlyCompleted += 1;
    }
  });
  await Promise.all(workers);

  return ok({
    inFlight: orders.length,
    polled,
    newlyCompleted,
    message: "Supplier status refreshed. No payments were changed and no dispatch was started or repeated.",
  });
}, ["reseller"]);
