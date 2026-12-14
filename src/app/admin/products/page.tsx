import { getAdminCatalogue } from "@/lib/current-store";
import { ProductsManager, type ProductRow } from "@/components/admin-products";

export const metadata = { title: "Store Products" };
export const dynamic = "force-dynamic";

export default async function AdminProductsPage() {
  const catalogue = await getAdminCatalogue();
  const rows: ProductRow[] = catalogue.map((p) => ({
    sku: p.sku,
    network: p.network,
    capacityGb: p.capacityGb,
    displayName: p.displayName,
    upstreamPriceMinor: p.upstreamPriceMinor,
    effectivePriceMinor: p.effectivePriceMinor,
    hidden: p.hidden,
    hasOverride: p.hasOverride,
    note: p.note,
  }));

  return (
    <div className="space-y-6">
      <div className="admin-card p-5 sm:p-6">
        <p className="text-lg font-extrabold text-white">Store Products</p>
        <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-400">
          Control what customers see. Hide a bundle, override its storefront price in cedis, or reset it to the upstream store settings. Changes apply the next time a storefront page loads.
        </p>
      </div>
      <ProductsManager products={rows} />
    </div>
  );
}
