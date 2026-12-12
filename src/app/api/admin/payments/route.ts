import { db } from "@/lib/db";
import { ok, withAuth } from "@/lib/api";
import { maskPhone } from "@/lib/phone";

/** GET /api/admin/payments - payment intents and their verification state. */
export const GET = withAuth(async () => {
  const intents = await db.paymentIntent.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      order: { select: { publicReference: true, recipient: true, sku: true } },
      _count: { select: { events: true } },
    },
  });
  return ok(
    intents.map((p) => ({
      id: p.id,
      reference: p.order.publicReference,
      provider: p.provider,
      providerReference: p.providerReference,
      amountMinor: p.amountMinor,
      currency: p.currency,
      status: p.status,
      verifiedAt: p.verifiedAt,
      recipient: maskPhone(p.order.recipient),
      sku: p.order.sku,
      events: p._count?.events ?? 0,
      createdAt: p.createdAt,
    }))
  );
}, ["super_admin", "admin"]);
