import { db } from "@/lib/db";
import { ok, withAuth } from "@/lib/api";
import { maskPhone } from "@/lib/phone";

/** GET /api/admin/payments - payment intents and aggregate checkout verification state. */
export const GET = withAuth(async () => {
  const [intents, aggregates] = await Promise.all([
    db.paymentIntent.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        order: { select: { publicReference: true, recipient: true, sku: true } },
        _count: { select: { events: true } },
      },
    }),
    db.bulkCheckout.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { _count: { select: { items: true } } },
    }),
  ]);

  const rows = [
    ...intents.map((payment) => ({
      id: `intent:${payment.id}`,
      reference: payment.order.publicReference,
      provider: payment.provider,
      providerReference: payment.providerReference,
      amountMinor: payment.amountMinor,
      currency: payment.currency,
      status: payment.status,
      verifiedAt: payment.verifiedAt,
      recipient: maskPhone(payment.order.recipient),
      sku: payment.order.sku,
      events: payment._count?.events ?? 0,
      createdAt: payment.createdAt,
    })),
    ...aggregates.map((bulk) => ({
      id: `bulk:${bulk.id}`,
      reference: bulk.publicReference,
      provider: bulk.provider,
      providerReference: bulk.providerReference,
      amountMinor: bulk.amountMinor,
      currency: bulk.currency,
      status: bulk.paymentStatus,
      verifiedAt: bulk.verifiedAt,
      recipient: `${bulk._count.items} ${bulk._count.items === 1 ? "recipient" : "recipients"}`,
      sku: `${bulk._count.items} individual bundle orders · ${bulk.storeScope} store`,
      events: 0,
      createdAt: bulk.createdAt,
    })),
  ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 100);

  return ok(rows);
}, ["super_admin", "admin"]);
