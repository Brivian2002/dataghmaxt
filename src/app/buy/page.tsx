export const dynamic = "force-dynamic";

import { Suspense } from "react";
import { db } from "@/lib/db";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { BuyFlow } from "@/components/buy-flow";

export const metadata = { title: "Buy Data" };

export default async function BuyPage() {
  const products = await db.product.findMany({ where: { isActive: true }, orderBy: { sortOrder: "asc" } });
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10">
        <p className="section-eyebrow">No account needed</p>
        <h1 className="mt-1 text-3xl font-extrabold text-brand-navy">Buy a data bundle</h1>
        <div className="underline-bar" />
        <p className="mt-4 max-w-xl text-sm text-brand-muted">
          Select a network, pick a bundle, enter the recipient number and pay by card. Payments are verified
          server-side before your bundle is dispatched to a supplier store.
        </p>
        <div className="mt-10">
          <Suspense fallback={<p className="text-sm text-brand-muted">Loading bundles…</p>}>
            <BuyFlow
              products={products.map((p) => ({
                sku: p.sku,
                network: p.network,
                capacityGb: p.capacityGb,
                displayName: p.displayName,
                priceMinor: p.sellingPriceMinor,
              }))}
            />
          </Suspense>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
