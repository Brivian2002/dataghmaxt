export const dynamic = "force-dynamic";

import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { OrderTracker } from "@/components/order-tracker";
import { maskPhone } from "@/lib/phone";
import { orderStage } from "@/lib/state";

export const metadata = { title: "Order Status" };

export default async function OrderPage({ params }: { params: Promise<{ reference: string }> }) {
  const { reference } = await params;
  const order = await db.internalOrder.findUnique({
    where: { publicReference: decodeURIComponent(reference) },
    include: { actualSupplier: { select: { displayName: true } } },
  });
  if (!order) notFound();

  const stage = orderStage(order.paymentStatus, order.supplierStatus);
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">
        <h1 className="text-3xl font-extrabold text-brand-navy">Track your order</h1>
        <div className="underline-bar" />
        <div className="mt-8">
          <OrderTracker
            initial={{
              reference: order.publicReference,
              sku: order.sku,
              network: order.network,
              capacityGb: order.capacityGb,
              amountMinor: order.sellingPriceMinor,
              recipient: maskPhone(order.recipient),
              paymentStatus: order.paymentStatus,
              supplierStatus: order.supplierStatus,
              stage,
              supplierName: order.actualSupplier?.displayName ?? null,
              createdAt: order.createdAt.toISOString(),
              updatedAt: order.updatedAt.toISOString(),
            }}
          />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
