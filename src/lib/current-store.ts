const DEFAULT_PUBLIC_API_BASE = "https://api.datamartgh.shop/api/v1";
const DEFAULT_STORE_SLUG = "brivian-ltd";
/** Honest, stable UA for all server-side DataMart API calls (avoids empty-UA bot filtering). */
export const UPSTREAM_USER_AGENT = "DataGHmart/1.0 (+https://dataghmart.vercel.app)";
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
  priceSource: "customer-store";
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

export interface MashupPackage {
  title: string;
  priceMinor: number;
  dataMb: number;
  onnetMinutes: number;
  offnetMinutes: number;
  sms: number;
  validityDays: number;
}

function settings() {
  return {
    base: (process.env.DATAMART_PUBLIC_API_BASE_URL ?? process.env.DATAMART_API_BASE_URL ?? DEFAULT_PUBLIC_API_BASE).replace(/\/$/, ""),
    slug: process.env.DATAMART_PUBLIC_STORE_SLUG ?? DEFAULT_STORE_SLUG,
  };
}

async function fetchJson(url: string): Promise<Record<string, unknown> | null> {
  try {
    const response = await fetch(url, {
      cache: "no-store",
      headers: { Accept: "application/json", "User-Agent": UPSTREAM_USER_AGENT },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    return (await response.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function dataObject(body: Record<string, unknown> | null): Record<string, unknown> | null {
  return body?.data && typeof body.data === "object" ? body.data as Record<string, unknown> : null;
}

export async function fetchMashupPackages(): Promise<MashupPackage[]> {
  const { base, slug } = settings();
  const body = await fetchJson(`${base}/agent-stores/stores/${encodeURIComponent(slug)}/mashup`);
  const data = dataObject(body);
  const rows = Array.isArray(data?.products) ? data.products as Array<Record<string, unknown>> : [];
  if (body?.status !== "success" || data?.available !== true) return [];
  return rows.flatMap((row) => {
    const price = Number(row.sellingPrice);
    const dataMb = Number(row.mb);
    if (row.isActive === false || !Number.isFinite(price) || price <= 0 || !Number.isFinite(dataMb) || dataMb <= 0) return [];
    return [{
      title: `${dataMb >= 1024 ? `${(dataMb / 1024).toFixed(2)}GB` : `${dataMb}MB`} MTN MashUp`,
      priceMinor: Math.round(price * 100),
      dataMb,
      onnetMinutes: Number(row.onnetMins ?? 0),
      offnetMinutes: Number(row.offnetMins ?? 0),
      sms: Number(row.sms ?? 0),
      validityDays: Number(row.validityDays ?? 30),
    }];
  });
}

export async function fetchCurrentStoreProducts(): Promise<CurrentStoreProduct[] | null> {
  const { base, slug } = settings();
  const body = await fetchJson(`${base}/agent-stores/stores/${encodeURIComponent(slug)}/products`);
  const data = dataObject(body);
  const rows = Array.isArray(data?.products) ? data.products as Array<Record<string, unknown>> : null;
  if (body?.status !== "success" || !rows) return null;
  const bySku = new Map<string, CurrentStoreProduct>();
  for (const row of rows) {
    const upstreamNetwork = String(row.network ?? "").toUpperCase();
    const network = NETWORK_BY_UPSTREAM[upstreamNetwork] ?? upstreamNetwork;
    const capacityGb = Number(row.capacity ?? row.capacity_gb ?? 0);
    const livePrice = Number(row.guestSellingPrice ?? row.sellingPrice);
    if (!network || !Number.isFinite(capacityGb) || capacityGb <= 0 || !Number.isFinite(livePrice) || livePrice <= 0) continue;
    const priceMinor = Math.round(livePrice * 100);
    const wasPrice = Number(row.wasPrice);
    const originalPriceMinor = Number.isFinite(wasPrice) && wasPrice > livePrice ? Math.round(wasPrice * 100) : null;
    const sku = `${network}-${capacityGb}GB`;
    const cost = Number(row.basePrice ?? livePrice);
    const product: CurrentStoreProduct = {
      upstreamProductId: String(row._id ?? row.id ?? ""),
      sku,
      network,
      capacityGb,
      displayName: String(row.displayName ?? `${NETWORK_LABELS[network] ?? network} ${capacityGb}GB Data Bundle`),
      costMinor: Number.isFinite(cost) && cost >= 0 ? Math.round(cost * 100) : priceMinor,
      priceMinor,
      originalPriceMinor,
      isOnSale: originalPriceMinor !== null || row.isOnSale === true,
      priceSource: "customer-store",
      availability: row.isActive === false || row.inStock === false ? "unavailable" : "available",
    };
    const existing = bySku.get(sku);
    if (!existing || product.priceMinor < existing.priceMinor) bySku.set(sku, product);
  }
  return [...bySku.values()].sort((a, b) => a.network.localeCompare(b.network) || a.capacityGb - b.capacityGb);
}

export async function getStorefrontCatalogue(): Promise<StorefrontProduct[]> {
  const live = await fetchCurrentStoreProducts();
  if (!live) return [];
  return live.filter((p) => p.availability === "available").map(({ costMinor: _costMinor, upstreamProductId: _upstreamProductId, priceSource: _priceSource, availability: _availability, ...product }) => product);
}

export async function getCurrentStoreProduct(sku: string): Promise<CurrentStoreProduct | null> {
  const products = await fetchCurrentStoreProducts();
  return products?.find((p) => p.sku === sku && p.availability === "available") ?? null;
}
