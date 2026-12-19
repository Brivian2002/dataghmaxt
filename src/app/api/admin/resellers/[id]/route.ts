import { db } from "@/lib/db";
import { err, ok, withAuth } from "@/lib/api";
import { resellerAvailableBalanceMinor } from "@/lib/profit";
import { maskPhone } from "@/lib/phone";

export const GET = withAuth<{ params: Promise<{ id: string }> }>(async (_req, { params }) => {
  const { id } = await params;
  if (!id) return err("Reseller id is required", 422);
  const reseller = await db.reseller.findUnique({
    where: { id },
    include: { user: { select: { email: true } }, parent: { select: { username: true, storeName: true } } },
  });
  if (!reseller) return err("Reseller not found", 404);

  const [orders, ledger, withdrawals, availableMinor] = await Promise.all([
    db.internalOrder.findMany({
      where: { resellerId: id }, orderBy: { createdAt: "desc" }, take: 100,
      include: { customer: { select: { normalizedPhone: true } }, intents: { orderBy: { createdAt: "desc" }, take: 1, select: { status: true } } },
    }),
    db.resellerEarningsLedger.findMany({ where: { resellerId: id }, orderBy: { createdAt: "desc" }, take: 100 }),
    db.withdrawalRequest.findMany({ where: { resellerId: id }, orderBy: { createdAt: "desc" }, take: 100 }),
    resellerAvailableBalanceMinor(id),
  ]);

  const realizedMinor = ledger.reduce((sum, row) => sum + row.creditMinor - row.debitMinor, 0);
  return ok({
    reseller: {
      id: reseller.id, username: reseller.username, storeName: reseller.storeName,
      email: reseller.user.email, status: reseller.status, parent: reseller.parent?.storeName ?? reseller.parent?.username ?? null,
      availableMinor, realizedMinor,
    },
    orders: orders.map((order) => ({
      id: order.id, reference: order.publicReference, sku: order.sku, network: order.network,
      capacityGb: order.capacityGb, sellingPriceMinor: order.sellingPriceMinor,
      paymentStatus: order.paymentStatus, supplierStatus: order.supplierStatus,
      customer: maskPhone(order.customer.normalizedPhone), createdAt: order.createdAt,
    })),
    earnings: ledger.map((row) => ({ id: row.id, reference: row.reference, creditMinor: row.creditMinor, debitMinor: row.debitMinor, status: row.status, createdAt: row.createdAt })),
    withdrawals: withdrawals.map((row) => ({
      id: row.id, amountMinor: row.amountMinor, method: row.method, network: row.momoNetwork,
      recipientPhone: maskPhone(row.recipientPhone), status: row.status, adminNote: row.adminNote,
      payoutReference: row.payoutReference, createdAt: row.createdAt, reviewedAt: row.reviewedAt,
    })),
  });
}, ["super_admin", "admin"]);
