export const dynamic = "force-dynamic";

import { db } from "@/lib/db";
import { Badge } from "@/components/ui";
import { formatGHS } from "@/lib/money";
import { UPSTREAM_NETWORK } from "@/lib/phone";

export const metadata = { title: "Product Comparison" };

const NETWORK_NAMES: Record<string, string> = { MTN: "MTN", TELECEL: "Telecel", AIRTELTIGO: "AirtelTigo" };

export default async function AdminCataloguePage() {
  const products = await db.product.findMany({ orderBy: { sortOrder: "asc" }, include: { supplierProducts: { include: { supplier: true } } } });

  return (
    <div className="space-y-5">
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[860px]">
          <thead className="border-b border-brand-line bg-brand-cloud">
            <tr>
              <th className="th">SKU</th>
              <th className="th">Bundle</th>
              <th className="th">Upstream code</th>
              <th className="th">Retail</th>
              <th className="th">DataGHmart (SIMPLE)</th>
              <th className="th">SwiftBundle GH (FULL)</th>
              <th className="th">Best margin</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-line/70">
            {products.map((p) => {
              const simple = p.supplierProducts.find((sp) => sp.supplier.internalCode === "datamart_simple");
              const full = p.supplierProducts.find((sp) => sp.supplier.internalCode === "datamart_full");
              const offer = (sp?: typeof simple) =>
                sp ? (
                  <span className="inline-flex items-center gap-2">
                    <span className="font-semibold">{formatGHS(sp.supplierCostMinor)}</span>
                    <Badge tone={sp.availability === "available" ? "success" : "danger"}>{sp.availability}</Badge>
                  </span>
                ) : (
                  <span className="text-xs text-brand-muted">not mapped</span>
                );
              const best = [simple, full].filter((x) => x && x.availability === "available").sort((a, b) => a!.supplierCostMinor - b!.supplierCostMinor)[0];
              return (
                <tr key={p.id} className="hover:bg-brand-cloud/60">
                  <td className="td font-mono text-xs">{p.sku}</td>
                  <td className="td font-semibold whitespace-nowrap">{NETWORK_NAMES[p.network]} {p.capacityGb}GB</td>
                  <td className="td font-mono text-xs">{UPSTREAM_NETWORK[p.network]}</td>
                  <td className="td font-bold text-brand-goldHover">{formatGHS(p.sellingPriceMinor)}</td>
                  <td className="td">{offer(simple)}</td>
                  <td className="td">{offer(full)}</td>
                  <td className="td">
                    {best ? (
                      <span className="chip bg-brand-success/15 text-emerald-700">
                        {formatGHS(p.sellingPriceMinor - best.supplierCostMinor)}
                      </span>
                    ) : (
                      <span className="text-xs text-brand-muted">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-brand-muted">
        One customer-facing catalogue per SKU; store-specific offers carry their own upstream codes, costs and
        availability (section 3). Prices here are platform retail values, editable in the seed/admin pricing workflow.
      </p>
    </div>
  );
}
