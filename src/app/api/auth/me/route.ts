import { db } from "@/lib/db";
import { ok, withAuth } from "@/lib/api";

export const GET = withAuth(async (_req, { user }) => {
  const customer = await db.customer.findUnique({ where: { userId: user.id } });
  const reseller = await db.reseller.findUnique({ where: { userId: user.id } });
  return ok({
    id: user.id,
    email: user.email,
    role: user.role,
    customerId: customer?.id ?? null,
    resellerId: reseller?.id ?? null,
  });
});
