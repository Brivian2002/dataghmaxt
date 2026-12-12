export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { MockCheckout } from "@/components/mock-checkout";

export const metadata = { title: "Secure Checkout" };

export default async function PayPage({ params }: { params: Promise<{ reference: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { reference } = await params;
  const order = await db.internalOrder.findUnique({
    where: { publicReference: decodeURIComponent(reference) },
    include: { intents: { orderBy: { createdAt: "desc" }, take: 1 } },
  });
  if (!order) notFound();

  const intent = order.intents[0];
  if (!intent || intent.provider !== "mock") {
    // Live gateway flow never lands here; order tracking handles status.
    notFound();
  }

  return (
    <MockCheckout
      reference={order.publicReference}
      amountMinor={intent.amountMinor}
      sku={order.sku}
      network={order.network === "MTN" ? "MTN" : order.network === "TELECEL" ? "Telecel" : "AirtelTigo"}
      capacityGb={order.capacityGb}
    />
  );
}
