import { getAdminCatalogue } from "@/lib/current-store";
import { ProductsManager, type ProductRow } from "@/components/admin-products";

export const metadata = { title: "Data pricing" };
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
    originalPriceMinor: p.originalPriceMinor,
    isOnSale: p.isOnSale,
    agentPriceMinor: p.agentPriceMinor,
    hidden: p.hidden,
    hasOverride: p.hasOverride,
    note: p.note,
  }));

  return (
    <div className="space-y-6">
      <div className="admin-card p-5 sm:p-6">
        <p className="text-lg font-extrabold text-white">Data pricing</p>
        <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-400">
          Keep customer prices, original catalogue prices, and reseller rates clear in one place. Changes apply the next time a storefront page loads.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-brand-gold/20 bg-brand-gold/5 px-4 py-3 text-xs text-slate-300">
          <span className="font-extrabold uppercase tracking-wider text-brand-goldLight">Reset window</span>
          <span>Review promotional prices through 31 December, then use each bundle’s reset control to clear a manual customer-price override.</span>
        </div>
      </div>
      <ProductsManager products={rows} />
    </div>
  );
}
