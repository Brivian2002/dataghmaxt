import Link from "next/link";
import { db } from "@/lib/db";
import { Badge } from "@/components/ui";
import { formatGHS } from "@/lib/money";
import { UPSTREAM_NETWORK } from "@/lib/phone";

export const metadata = { title: "Catalogue" };
const NETWORK_NAMES: Record<string, string> = { MTN: "MTN", TELECEL: "Telecel", AIRTELTIGO: "AirtelTigo" };
const NETWORKS = ["MTN", "TELECEL", "AIRTELTIGO"] as const;

export default async function AdminCataloguePage({ searchParams }: { searchParams?: Promise<{ network?: string }> }) {
  const params = await searchParams;
  const network = NETWORKS.includes(params?.network as typeof NETWORKS[number]) ? params?.network : undefined;
  const products = await db.product.findMany({
    where: network ? { network } : undefined,
    orderBy: [{ network: "asc" }, { sortOrder: "asc" }],
    include: { supplierProducts: { include: { supplier: true } } },
  });
  const allProducts = network ? await db.product.count() : products.length;
  const availableOffers = products.reduce((sum, product) => sum + product.supplierProducts.filter((offer) => offer.availability === "available").length, 0);

  return <div className="space-y-4">
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      <div className="admin-card p-3"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Bundles</p><p className="mt-1 text-xl font-extrabold text-white">{products.length}<span className="ml-1 text-xs font-medium text-slate-500">/ {allProducts}</span></p></div>
      <div className="admin-card p-3"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Available offers</p><p className="mt-1 text-xl font-extrabold text-white">{availableOffers}</p></div>
      <div className="admin-card col-span-2 flex items-center justify-between gap-2 p-3 sm:col-span-1"><div><p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Pricing</p><p className="mt-1 text-sm font-bold text-white">Customer catalogue</p></div><Link href="/admin/products" className="btn-outline-dark btn-sm">Manage prices</Link></div>
    </div>
    <form action="/admin/catalogue" className="admin-card flex flex-wrap items-center gap-2 p-3">
      <select name="network" aria-label="Filter by network" defaultValue={network ?? ""} className="input-dark !w-auto !py-2"><option value="">All networks</option>{NETWORKS.map((item) => <option key={item} value={item}>{NETWORK_NAMES[item]}</option>)}</select>
      <button className="btn-gold btn-sm">Filter</button><Link href="/admin/catalogue" className="btn-outline-dark btn-sm">Reset</Link>
      <span className="ml-auto text-[11px] text-slate-500">{products.length} bundles</span>
    </form>
    {products.length ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {products.map((product) => {
        const simple = product.supplierProducts.find((offer) => offer.supplier.internalCode === "datamart_simple");
        const full = product.supplierProducts.find((offer) => offer.supplier.internalCode === "datamart_full");
        const best = [simple, full].filter((offer) => offer?.availability === "available").sort((a, b) => a!.supplierCostMinor - b!.supplierCostMinor)[0];
        const supplierOffer = (offer: typeof simple, label: string) => <div className="rounded-xl border border-white/10 bg-white/[0.025] px-3 py-2"><div className="flex items-center justify-between gap-2"><span className="text-[10px] text-slate-400">{label}</span>{offer ? <Badge tone={offer.availability === "available" ? "success" : "danger"}>{offer.availability}</Badge> : <span className="text-[10px] text-slate-500">unmapped</span>}</div><p className="mt-1 text-sm font-bold text-white">{offer ? formatGHS(offer.supplierCostMinor) : "—"}</p></div>;
        return <article key={product.id} className="admin-card p-3.5">
          <div className="flex items-start justify-between gap-3"><div><div className="flex items-center gap-2"><span className="chip bg-brand-gold/15 text-brand-goldLight">{NETWORK_NAMES[product.network] ?? product.network}</span><span className="text-xs text-slate-400">{product.capacityGb} GB</span></div><p className="mt-2 font-mono text-[10px] text-slate-500">{product.sku} · {UPSTREAM_NETWORK[product.network]}</p></div><div className="text-right"><p className="text-[10px] text-slate-400">Retail</p><p className="font-extrabold text-brand-goldLight">{formatGHS(product.sellingPriceMinor)}</p></div></div>
          <div className="mt-3 grid grid-cols-2 gap-2">{supplierOffer(simple, "DataGHmart")}{supplierOffer(full, "SwiftBundle GH")}</div>
          <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2 text-[11px]"><span className="text-slate-400">Best available margin</span><span className="font-bold text-emerald-300">{best ? formatGHS(product.sellingPriceMinor - best.supplierCostMinor) : "—"}</span></div>
        </article>;
      })}
    </div> : <div className="admin-card p-6 text-sm text-slate-400">No catalogue bundles match this network.</div>}
  </div>;
}
