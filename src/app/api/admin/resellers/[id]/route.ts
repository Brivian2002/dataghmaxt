import { db } from "@/lib/db";
import { err, ok, withAuth } from "@/lib/api";
import { resellerAvailableBalanceMinor } from "@/lib/profit";
import { repairCompletedOrderFinancials, repairMissingResellerProfits } from "@/lib/routing";
import { maskPhone } from "@/lib/phone";

export const GET = withAuth<{ params: Promise<{ id: string }> }>(async (_req, { params, user }) => {
  const { id } = await params;
  if (!id) return err("Reseller id is required", 422);
  const reseller = await db.reseller.findUnique({
    where: { id },
    include: { user: { select: { email: true } }, parent: { select: { username: true, storeName: true } } },
  });
  if (!reseller) return err("Reseller not found", 404);
  await repairCompletedOrderFinancials(20, id).catch(() => null);
  await repairMissingResellerProfits(100, id).catch(() => null);

  const [orders, ledger, withdrawals, availableMinor, lifetimeCount, verifiedCount, completedCount, sales] = await Promise.all([
    db.internalOrder.findMany({
      where: { resellerId: id }, orderBy: { createdAt: "desc" }, take: 500,
      include: { customer: { select: { normalizedPhone: true, name: true } }, intents: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true } } },
    }),
    db.resellerEarningsLedger.findMany({ where: { resellerId: id }, orderBy: { createdAt: "desc" }, take: 100 }),
    db.withdrawalRequest.findMany({ where: { resellerId: id }, orderBy: { createdAt: "desc" }, take: 100 }),
    resellerAvailableBalanceMinor(id),
    db.internalOrder.count({ where: { resellerId: id } }),
    db.internalOrder.count({ where: { resellerId: id, paymentStatus: "payment_verified" } }),
    db.internalOrder.count({ where: { resellerId: id, paymentStatus: "payment_verified", supplierStatus: "completed" } }),
    db.internalOrder.aggregate({ where: { resellerId: id, paymentStatus: "payment_verified" }, _sum: { sellingPriceMinor: true } }),
  ]);

  const allOrderEarnings = await db.resellerEarningsLedger.findMany({ where: { resellerId: id, orderId: { not: null } }, select: { orderId: true, creditMinor: true, debitMinor: true } });
  const linkedOrderIds = [...new Set(allOrderEarnings.map((row) => row.orderId).filter((orderId): orderId is string => Boolean(orderId)))];
  const eligibleOrders = linkedOrderIds.length
    ? await db.internalOrder.findMany({ where: { id: { in: linkedOrderIds }, paymentStatus: "payment_verified", supplierStatus: "completed" }, select: { id: true } })
    : [];
  const eligibleIds = new Set(eligibleOrders.map((order) => order.id));
  const lifetimeRealizedMinor = allOrderEarnings.filter((row) => row.orderId && eligibleIds.has(row.orderId)).reduce((sum, row) => sum + row.creditMinor - row.debitMinor, 0);
  const earningsByOrder = new Map<string, number>();
  for (const row of allOrderEarnings) if (row.orderId && eligibleIds.has(row.orderId)) earningsByOrder.set(row.orderId, (earningsByOrder.get(row.orderId) ?? 0) + row.creditMinor - row.debitMinor);
  await db.auditLog.create({ data: { actorId: user.id, action: "view_reseller_customer_details", entityType: "reseller", entityId: id, newValue: JSON.stringify({ lifetimeOrderCount: lifetimeCount, customerOrdersReturned: orders.length }) } });
  return ok({
    reseller: {
      id: reseller.id, username: reseller.username, storeName: reseller.storeName,
      email: reseller.user.email, status: reseller.status, parent: reseller.parent?.storeName ?? reseller.parent?.username ?? null,
      availableMinor, realizedMinor: lifetimeRealizedMinor,
      lifetimeOrderCount: lifetimeCount, verifiedOrderCount: verifiedCount,
      completedVerifiedOrderCount: completedCount, verifiedSalesMinor: sales._sum.sellingPriceMinor ?? 0,
    },
    orders: orders.map((order) => ({
      id: order.id, reference: order.publicReference, sku: order.sku, network: order.network,
      capacityGb: order.capacityGb, sellingPriceMinor: order.sellingPriceMinor,
      paymentStatus: order.paymentStatus, supplierStatus: order.supplierStatus,
      customerName: order.customer.name, customerPhone: order.customer.normalizedPhone,
      resellerProfitMinor: order.paymentStatus === "payment_verified" && order.supplierStatus === "completed" ? earningsByOrder.get(order.id) ?? null : null,
      createdAt: order.createdAt,
    })),
    earnings: ledger.map((row) => {
      const eligible = !row.orderId || eligibleIds.has(row.orderId);
      return {
        id: row.id,
        reference: row.reference,
        creditMinor: eligible ? row.creditMinor : 0,
        debitMinor: eligible ? row.debitMinor : 0,
        status: eligible ? row.status : "not_available",
        createdAt: row.createdAt,
      };
    }),
    withdrawals: withdrawals.map((row) => ({
      id: row.id, amountMinor: row.amountMinor, method: row.method, network: row.momoNetwork,
      recipientPhone: maskPhone(row.recipientPhone), status: row.status, adminNote: row.adminNote,
      payoutReference: row.payoutReference, createdAt: row.createdAt, reviewedAt: row.reviewedAt,
    })),
  });
}, ["super_admin", "admin"]);
