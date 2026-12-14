import { db } from "@/lib/db";

const DEFAULT_PUBLIC_API_BASE = "https://api.datamartgh.shop/api/v1";
const DEFAULT_STORE_SLUG = "brivian-ltd";
const NETWORK_BY_UPSTREAM: Record<string, string> = { YELLO: "MTN", TELECEL: "TELECEL", AT_PREMIUM: "AIRTELTIGO" };
const NETWORK_LABELS: Record<string, string> = { MTN: "MTN", TELECEL: "Telecel", AIRTELTIGO: "AirtelTigo" };

export interface CurrentStoreProduct {
  upstreamProductId: string;
  sku: string;
  network: string;
  capacityGb: number;
  displayName: string;
  costMinor: number;
  priceMinor: number;
  originalPriceMinor: number | null;
  isOnSale: boolean;
  availability: "available" | "unavailable";
}

export interface StorefrontProduct {
  sku: string;
  network: string;
  capacityGb: number;
  displayName: string;
  priceMinor: number;
  originalPriceMinor: number | null;
  isOnSale: boolean;
}

function settings() {
  return {
    base: (process.env.DATAMART_PUBLIC_API_BASE_URL ?? DEFAULT_PUBLIC_API_BASE).replace(/\/$/, ""),
    slug: process.env.DATAMART_PUBLIC_STORE_SLUG ?? DEFAULT_STORE_SLUG,
  };
}

export async function fetchCurrentStoreProducts(): Promise<CurrentStoreProduct[] | null> {
  const { base, slug } = settings();
  try {
    const response = await fetch(`${base}/agent-stores/stores/${encodeURIComponent(slug)}/products`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    const body = (await response.json().catch(() => ({}))) as { data?: { products?: Array<Record<string, unknown>> } };
    const rows = Array.isArray(body.data?.products) ? body.data.products : [];
    const bySku = new Map<string, CurrentStoreProduct>();
    for (const row of rows) {
      const upstreamNetwork = String(row.network ?? "").toUpperCase();
      const network = NETWORK_BY_UPSTREAM[upstreamNetwork] ?? upstreamNetwork;
      const capacityGb = Number(row.capacity ?? row.capacity_gb ?? 0);
      const priceMinor = Math.round(Number(row.sellingPrice ?? row.guestSellingPrice ?? 0) * 100);
      const costMinor = Math.round(Number(row.basePrice ?? row.price ?? row.cost ?? 0) * 100);
      const wasPriceMinor = Math.round(Number(row.wasPrice ?? 0) * 100);
      const sku = `${network}-${capacityGb}GB`;
      if (!network || !Number.isFinite(capacityGb) || capacityGb <= 0 || priceMinor <= 0) continue;
      const product: CurrentStoreProduct = {
        upstreamProductId: String(row._id ?? row.id ?? sku),
        sku,
        network,
        capacityGb,
        displayName: `${NETWORK_LABELS[network] ?? network} ${capacityGb}GB Data Bundle`,
        costMinor,
        priceMinor,
        originalPriceMinor: wasPriceMinor > priceMinor ? wasPriceMinor : null,
        isOnSale: row.isOnSale === true || wasPriceMinor > priceMinor,
        availability: row.isActive === false || row.inStock === false ? "unavailable" : "available",
      };
      const existing = bySku.get(sku);
      if (!existing || product.priceMinor < existing.priceMinor) bySku.set(sku, product);
    }
    return [...bySku.values()].sort((a, b) => a.network.localeCompare(b.network) || a.capacityGb - b.capacityGb);
  } catch {
    return null;
  }
}

export async function getStorefrontCatalogue(): Promise<StorefrontProduct[]> {
  const live = await fetchCurrentStoreProducts();
  if (live) {
    return live.filter((p) => p.availability === "available").map(({ costMinor: _costMinor, upstreamProductId: _upstreamProductId, availability: _availability, ...product }) => product);
  }
  const fallback = await db.product.findMany({
    where: { isActive: true, supplierProducts: { some: { availability: "available", supplier: { enabled: true } } } },
    orderBy: { sortOrder: "asc" },
  });
  return fallback.map((p) => ({ sku: p.sku, network: p.network, capacityGb: p.capacityGb, displayName: p.displayName, priceMinor: p.sellingPriceMinor, originalPriceMinor: null, isOnSale: false }));
}

export async function getCurrentStoreProduct(sku: string): Promise<CurrentStoreProduct | null> {
  const products = await fetchCurrentStoreProducts();
  return products?.find((p) => p.sku === sku && p.availability === "available") ?? null;
}
