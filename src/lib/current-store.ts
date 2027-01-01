import { db } from "@/lib/db";
import { cleanCediText } from "@/lib/money";
import {
  isNetworkProductAvailable,
  networkAvailabilityScopeKey,
  NETWORK_AVAILABILITY_KEYS,
  resolveNetworkAvailability,
  type NetworkAvailabilityControl,
} from "@/lib/network-availability";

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
  priceSource: "customer-store" | "synced-catalogue";
  availability: "available" | "unavailable";
  isActive: boolean;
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
  /** Package identifier for the documented POST /mashup/purchase call. */
  comboCost?: number;
  dataMb: number;
  onnetMinutes: number;
  offnetMinutes: number;
  sms: number;
  validityDays: number;
}

function settings() {
  return {
    // The private store API base may be only an origin, not the /api/v1 public API.
    base: (process.env.DATAMART_PUBLIC_API_BASE_URL ?? DEFAULT_PUBLIC_API_BASE).replace(/\/$/, ""),
    slug: process.env.DATAMART_PUBLIC_STORE_SLUG ?? DEFAULT_STORE_SLUG,
  };
}

async function fetchJson(url: string, onFailure?: (reason: string) => void): Promise<Record<string, unknown> | null> {
  try {
    const response = await fetch(url, {
      cache: "no-store",
      headers: { Accept: "application/json", "User-Agent": UPSTREAM_USER_AGENT },
      signal: AbortSignal.timeout(12000),
    });
    if (!response.ok) {
      onFailure?.(`HTTP ${response.status}`);
      return null;
    }
    return (await response.json()) as Record<string, unknown>;
  } catch {
    onFailure?.("request or JSON parsing failed");
    return null;
  }
}

function dataObject(body: Record<string, unknown> | null): Record<string, unknown> | null {
  return body?.data && typeof body.data === "object" ? body.data as Record<string, unknown> : null;
}

/** Apply admin visibility and pricing overrides to fresh MashUp offers. */
async function applyMashupOverrides(offers: MashupPackage[]): Promise<MashupPackage[]> {
  try {
    const rows = await db.productOverride.findMany({ where: { sku: { startsWith: "MTN-MASHUP-" } }, select: { sku: true, hidden: true, priceOverrideMinor: true } });
    const bySku = new Map(rows.map((row) => [row.sku, row]));
    return offers.flatMap((offer) => {
      const override = bySku.get(`MTN-MASHUP-${Math.round(offer.dataMb)}MB`);
      if (override?.hidden) return [];
      return [{ ...offer, priceMinor: override?.priceOverrideMinor && override.priceOverrideMinor > 0 ? override.priceOverrideMinor : offer.priceMinor }];
    });
  } catch {
    return offers;
  }
}

export async function fetchMashupPackages(options: { resellerId?: string | null; ignoreNetworkAvailabilityOverride?: boolean; ignoreProductOverrides?: boolean } = {}): Promise<MashupPackage[]> {
  const scopeKey = networkAvailabilityScopeKey(options.resellerId);
  const networkOverrides = options.ignoreNetworkAvailabilityOverride ? new Map<string, boolean>() : await networkAvailabilityOverrideMap(scopeKey);
  const forceOutOfStock = networkOverrides.get("MASHUP");
  if (forceOutOfStock === true) return [];
  const { base, slug } = settings();
  const body = await fetchJson(
    `${base}/agent-stores/stores/${encodeURIComponent(slug)}/mashup`,
    (reason) => console.warn(`[current-store] MashUp feed request failed: ${reason}`),
  );
  const data = dataObject(body);
  const rows = Array.isArray(data?.products) ? data.products as Array<Record<string, unknown>> : [];
  if (body?.status !== "success" || !data || data.available !== true || !Array.isArray(data.products)) {
    if (body) console.warn("[current-store] MashUp feed response rejected", {
      status: body.status === "success" ? "success" : "unexpected",
      available: data?.available === true ? "true" : data?.available === false ? "false" : typeof data?.available,
      products: Array.isArray(data?.products) ? data.products.length : "missing or invalid",
    });
    return [];
  }
  let inactiveRows = 0;
  let unavailableRows = 0;
  let invalidRows = 0;
  const parsed = rows.flatMap((row) => {
    const price = Number(row.sellingPrice);
    const dataMb = Number(row.mb);
    // Match the build-time sync: only an explicit inactive flag rejects a row.
    // The top-level feed must still confirm availability; optional stock flags,
    // when present, must positively confirm the row.
    const hasStockSignal = Object.prototype.hasOwnProperty.call(row, "inStock");
    if (row.isActive === false) {
      inactiveRows += 1;
      return [];
    }
    if ((hasStockSignal && row.inStock !== true) || row.outOfStock === true) {
      unavailableRows += 1;
      return [];
    }
    if (!Number.isFinite(price) || price <= 0 || !Number.isFinite(dataMb) || dataMb <= 0) {
      invalidRows += 1;
      return [];
    }
    return [{
      title: cleanCediText(
        `${dataMb >= 1024 ? `${(dataMb / 1024).toFixed(2)}GB` : `${dataMb}MB`} MTN MashUp`
      ),
      priceMinor: Math.round(price * 100),
      comboCost: Number.isFinite(Number(row.comboCost)) && Number(row.comboCost) > 0 ? Number(row.comboCost) : undefined,
      dataMb,
      onnetMinutes: Number(row.onnetMins ?? 0),
      offnetMinutes: Number(row.offnetMins ?? 0),
      sms: Number(row.sms ?? 0),
      validityDays: Number(row.validityDays ?? 30),
    }];
  });
  if (rows.length > 0 && parsed.length === 0) console.warn("[current-store] MashUp feed had no usable offers", {
    rows: rows.length,
    inactiveRows,
    unavailableRows,
    invalidRows,
  });
  return options.ignoreProductOverrides ? parsed : applyMashupOverrides(parsed);
}

/** Normalized upstream store identity, secured for future updates (section 8). */
export interface StoreProfile {
  storeSlug: string;
  storeName: string;
  description: string | null;
  logoUrl: string | null;
  whatsapp: string | null;
  rating: number | null;
  expressEnabled: boolean;
  lastSyncedAt: string;
  source: "synced-profile" | "live-feed";
}

/**
 * Store identity for future features (branding, support widgets,
 * notifications). Reads the row secured by every build sync first; if it is
 * missing, one live request to the products feed fills the gap.
 */
export async function fetchStoreProfile(): Promise<StoreProfile | null> {
  const { slug } = settings();
  try {
    const row = await db.storeProfile.findUnique({ where: { storeSlug: slug } });
    if (row) {
      return {
        storeSlug: row.storeSlug,
        storeName: row.storeName,
        description: row.description,
        logoUrl: row.logoUrl,
        whatsapp: row.whatsapp,
        rating: row.rating,
        expressEnabled: row.expressEnabled,
        lastSyncedAt: row.lastSyncedAt.toISOString(),
        source: "synced-profile",
      };
    }
  } catch (e) {
    console.error("[current-store] store profile lookup failed:", e instanceof Error ? e.message : e);
  }

  const { base } = settings();
  const body = await fetchJson(`${base}/agent-stores/stores/${encodeURIComponent(slug)}/products`);
  const store = dataObject(body)?.store as Record<string, unknown> | undefined;
  if (!store) return null;
  return {
    storeSlug: slug,
    storeName: String(store.name ?? "DataGHmart"),
    description: store.description ? String(store.description) : null,
    logoUrl: store.logo ? String(store.logo) : null,
    whatsapp: store.whatsapp ? String(store.whatsapp).replace(/[^0-9+]/g, "") : null,
    rating: Number.isFinite(Number(store.rating)) ? Number(store.rating) : null,
    expressEnabled: store.expressEnabled === true,
    lastSyncedAt: new Date().toISOString(),
    source: "live-feed",
  };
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
    // The owner confirmed AirtelTigo inventory while the provider stock flags remain stale.
    const ownerConfirmedAtStock = upstreamNetwork === "AT_PREMIUM" && row.isActive === true;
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
      isActive: row.isActive !== false,
      availability: row.isActive === false || (!ownerConfirmedAtStock && (row.inStock !== true || row.outOfStock === true)) ? "unavailable" : "available",
    };
    const existing = bySku.get(sku);
    if (
      !existing ||
      (product.availability === "available" && existing.availability !== "available") ||
      (product.availability === existing.availability && product.isActive && !existing.isActive) ||
      (product.availability === existing.availability && product.isActive === existing.isActive && product.priceMinor < existing.priceMinor)
    ) bySku.set(sku, product);
  }
  return [...bySku.values()].sort((a, b) => a.network.localeCompare(b.network) || a.capacityGb - b.capacityGb);
}

/**
 * Fallback catalogue from the synced database rows (refreshed by every build
 * and by Admin > Suppliers > Sync catalogue). Served when the live
 * customer-store feed cannot be reached from this runtime, so the storefront,
 * /buy and the public catalogue API never render empty because one upstream
 * fetch failed. Prices were captured from the same customer-store feed at
 * sync time, so they still match the store's published prices.
 */
async function syncedCatalogueFallback(): Promise<StorefrontProduct[]> {
  try {
    const rows = await db.product.findMany({
      where: { isActive: true, supplierProducts: { some: { isActive: true, availability: "available", supplier: { enabled: true } } } },
      orderBy: [{ network: "asc" }, { capacityGb: "asc" }],
    });
    return rows.map((p) => ({
      sku: p.sku,
      network: p.network,
      capacityGb: p.capacityGb,
      displayName: p.displayName,
      priceMinor: p.sellingPriceMinor,
      originalPriceMinor: null,
      isOnSale: false,
    }));
  } catch (e) {
    console.error("[current-store] synced catalogue fallback failed:", e instanceof Error ? e.message : e);
    return [];
  }
}

/**
 * Fallback single-product lookup against the synced catalogue, including the
 * supplier mapping needed for checkout (upstreamProductId + cost).
 */
async function syncedProductFallback(sku: string): Promise<CurrentStoreProduct | null> {
  try {
    const mapping = await db.supplierCatalogueProduct.findFirst({
      where: { canonicalSku: sku, isActive: true, availability: "available", supplier: { enabled: true } },
      orderBy: { supplierCostMinor: "asc" },
    });
    if (!mapping) return null;
    const product = await db.product.findUnique({ where: { sku } });
    const network = product?.network ?? mapping.network;
    const capacityGb = product?.capacityGb ?? mapping.capacityGb;
    return {
      upstreamProductId: mapping.upstreamProductId,
      sku,
      network,
      capacityGb,
      displayName: product?.displayName ?? `${NETWORK_LABELS[network] ?? network} ${capacityGb}GB Data Bundle`,
      costMinor: mapping.supplierCostMinor,
      priceMinor: product?.sellingPriceMinor ?? mapping.supplierCostMinor,
      originalPriceMinor: null,
      isOnSale: false,
      isActive: true,
      priceSource: "synced-catalogue",
      availability: "available",
    };
  } catch (e) {
    console.error("[current-store] synced product fallback failed:", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Admin overrides keyed by SKU (hidden flag + pesewas price override). Never throws. */
async function overrideMap(): Promise<Map<string, { hidden: boolean; priceOverrideMinor: number | null }>> {
  try {
    const rows = await db.productOverride.findMany();
    return new Map(rows.map((r) => [r.sku, { hidden: r.hidden, priceOverrideMinor: r.priceOverrideMinor }]));
  } catch (e) {
    console.error("[current-store] override lookup failed:", e instanceof Error ? e.message : e);
    return new Map();
  }
}

/** One global network override map shared by every storefront. */
async function networkAvailabilityOverrideMap(scopeKey: string): Promise<Map<string, boolean>> {
  try {
    const rows = await db.networkAvailabilityOverride.findMany({ where: { scopeKey }, select: { network: true, forceOutOfStock: true } });
    return new Map(rows.map((row) => [row.network, row.forceOutOfStock]));
  } catch (e) {
    console.error("[current-store] network availability lookup failed:", e instanceof Error ? e.message : e);
    throw e;
  }
}

/** Apply one override to a storefront product: hidden -> null, price override -> replaced price. */
function applyOverride(
  product: StorefrontProduct,
  override?: { hidden: boolean; priceOverrideMinor: number | null },
): StorefrontProduct | null {
  if (!override) return product;
  if (override.hidden) return null;
  const price = override.priceOverrideMinor;
  if (price != null && Number.isFinite(price) && price > 0) {
    const priceMinor = Math.round(price);
    return {
      ...product,
      priceMinor,
      originalPriceMinor: priceMinor < product.priceMinor ? product.priceMinor : null,
      isOnSale: priceMinor < product.priceMinor,
    };
  }
  return product;
}

export async function getStorefrontCatalogue(options: { resellerId?: string | null } = {}): Promise<StorefrontProduct[]> {
  const scopeKey = networkAvailabilityScopeKey(options.resellerId);
  const [live, overrides, networkOverrides] = await Promise.all([
    fetchCurrentStoreProducts(),
    overrideMap(),
    networkAvailabilityOverrideMap(scopeKey),
  ]);
  if (live !== null) {
    return live
      .filter((p) => isNetworkProductAvailable(p, networkOverrides.get(p.network)))
      .map(({ costMinor: _costMinor, upstreamProductId: _upstreamProductId, priceSource: _priceSource, availability: _availability, isActive: _isActive, ...product }) => product)
      .map((p) => applyOverride(p, overrides.get(p.sku)))
      .filter((p): p is StorefrontProduct => p !== null);
  }
  // The live customer-store feed is unreachable from this runtime - use the
  // synced catalogue as a resilient fallback. A successful empty feed stays
  // empty so stale offers are not exposed as available.
  const fallback = await syncedCatalogueFallback();
  return fallback
    .filter((p) => networkOverrides.get(p.network) !== true)
    .map((p) => applyOverride(p, overrides.get(p.sku)))
    .filter((p): p is StorefrontProduct => p !== null);
}

export async function getCurrentStoreProduct(sku: string, options: { requireFreshStock?: boolean; resellerId?: string | null } = {}): Promise<CurrentStoreProduct | null> {
  const scopeKey = networkAvailabilityScopeKey(options.resellerId);
  const [products, overrides, networkOverrides] = await Promise.all([
    fetchCurrentStoreProducts(),
    overrideMap(),
    networkAvailabilityOverrideMap(scopeKey),
  ]);
  if (products !== null) {
    const live = products.find((p) => p.sku === sku);
    if (!live || !isNetworkProductAvailable(live, networkOverrides.get(live.network))) return null;
    const override = overrides.get(sku);
    if (override?.hidden) return null;
    if (override?.priceOverrideMinor != null && override.priceOverrideMinor > 0) {
      return { ...live, priceMinor: Math.round(override.priceOverrideMinor) };
    }
    return live;
  }
  if (options.requireFreshStock) return null;
  // Only use the synced mapping when the live catalogue could not be reached.
  // A successful feed is authoritative, including an empty feed or a SKU that
  // is now marked out of stock.
  const fallback = await syncedProductFallback(sku);
  if (!fallback || !isNetworkProductAvailable(fallback, networkOverrides.get(fallback.network))) return null;
  const override = overrides.get(sku);
  if (override?.hidden) return null;
  if (override?.priceOverrideMinor != null && override.priceOverrideMinor > 0) {
    return { ...fallback, priceMinor: Math.round(override.priceOverrideMinor) };
  }
  return fallback;
}

/** Effective and provider network state for the dashboard switch panel. */
export async function getNetworkAvailabilityControls(resellerId?: string | null): Promise<NetworkAvailabilityControl[]> {
  const scopeKey = networkAvailabilityScopeKey(resellerId);
  const [liveProducts, mashupOffers, overrides] = await Promise.all([
    fetchCurrentStoreProducts(),
    fetchMashupPackages({ resellerId, ignoreNetworkAvailabilityOverride: true, ignoreProductOverrides: true }),
    networkAvailabilityOverrideMap(scopeKey),
  ]);
  const providerAvailable = new Map<string, boolean>(NETWORK_AVAILABILITY_KEYS.map((network) => [network, false]));
  if (liveProducts !== null) {
    for (const product of liveProducts) {
      if (isNetworkProductAvailable(product, undefined)) providerAvailable.set(product.network, true);
    }
  } else {
    const fallback = await syncedCatalogueFallback();
    const mappings = fallback.length ? await db.supplierCatalogueProduct.findMany({
      where: {
        canonicalSku: { in: fallback.map((product) => product.sku) },
        isActive: true,
        availability: "available",
        supplier: { enabled: true },
      },
      select: { canonicalSku: true },
    }) : [];
    const availableSkus = new Set(mappings.map((mapping) => mapping.canonicalSku));
    for (const product of fallback) if (availableSkus.has(product.sku)) providerAvailable.set(product.network, true);
  }
  if (mashupOffers.length > 0) providerAvailable.set("MASHUP", true);
  return NETWORK_AVAILABILITY_KEYS.map((network) => {
    const available = providerAvailable.get(network) ?? false;
    const override = overrides.get(network) ?? null;
    return { network, providerAvailable: available, enabled: resolveNetworkAvailability(available, override), override };
  });
}

/** One row of the Admin > Store Products table. */
export interface AdminCatalogueRow {
  sku: string;
  network: string;
  capacityGb: number;
  displayName: string;
  /** Upstream (customer-store / synced) price in pesewas. */
  upstreamPriceMinor: number;
  /** Price after admin overrides, in pesewas. */
  effectivePriceMinor: number;
  originalPriceMinor: number | null;
  isOnSale: boolean;
  agentPriceMinor: number | null;
  hidden: boolean;
  hasOverride: boolean;
  note: string | null;
}

/**
 * Full admin catalogue: live customer-store feed merged with the synced
 * database rows, joined with admin overrides. Includes hidden bundles so the
 * admin can see and re-show them. Never throws - a broken source degrades to
 * the other one.
 */
export async function getAdminCatalogue(): Promise<AdminCatalogueRow[]> {
  const [live, overrides] = await Promise.all([
    fetchCurrentStoreProducts().catch(() => null),
    overrideMap(),
  ]);

  const base = new Map<string, StorefrontProduct>();
  if (live && live.length > 0) {
    for (const p of live) {
      base.set(p.sku, {
        sku: p.sku,
        network: p.network,
        capacityGb: p.capacityGb,
        displayName: p.displayName,
        priceMinor: p.priceMinor,
        originalPriceMinor: p.originalPriceMinor,
        isOnSale: p.isOnSale,
      });
    }
  }
  try {
    const rows = await db.product.findMany({ where: { isActive: true }, orderBy: [{ network: "asc" }, { capacityGb: "asc" }] });
    for (const p of rows) {
      if (!base.has(p.sku)) {
        base.set(p.sku, {
          sku: p.sku,
          network: p.network,
          capacityGb: p.capacityGb,
          displayName: p.displayName,
          priceMinor: p.sellingPriceMinor,
          originalPriceMinor: null,
          isOnSale: false,
        });
      }
    }
  } catch (e) {
    console.error("[current-store] admin catalogue db merge failed:", e instanceof Error ? e.message : e);
  }

  const notes = new Map<string, string>();
  const hiddenFlags = new Map<string, boolean>();
  const priceOverrides = new Map<string, number>();
  const agentPrices = new Map<string, number | null>();
  for (const [sku, o] of overrides) {
    hiddenFlags.set(sku, o.hidden);
    if (o.priceOverrideMinor != null && o.priceOverrideMinor > 0) priceOverrides.set(sku, o.priceOverrideMinor);
  }
  try {
    const rows = await db.productOverride.findMany();
    for (const r of rows) if (r.note) notes.set(r.sku, r.note);
  } catch {
    // notes are cosmetic - ignore lookup failures
  }

  try {
    const rows = await db.product.findMany({ select: { sku: true, agentPriceMinor: true } });
    for (const row of rows) agentPrices.set(row.sku, row.agentPriceMinor);
  } catch {
    // Agent prices are optional during an older deployment; keep the UI usable.
  }

  const standardRows = [...base.values()]
    .map((p) => {
      const priceOverride = priceOverrides.get(p.sku);
      const hidden = hiddenFlags.get(p.sku) ?? false;
      return {
        sku: p.sku,
        network: p.network,
        capacityGb: p.capacityGb,
        displayName: p.displayName,
        upstreamPriceMinor: p.priceMinor,
        effectivePriceMinor: priceOverride ?? p.priceMinor,
        originalPriceMinor: p.originalPriceMinor,
        isOnSale: p.isOnSale,
        agentPriceMinor: agentPrices.get(p.sku) ?? null,
        hidden,
        hasOverride: hidden || priceOverride != null,
        note: notes.get(p.sku) ?? null,
      };
    });
  const mashupRows = (await fetchMashupPackages()).map((offer) => {
    const sku = `MTN-MASHUP-${Math.round(offer.dataMb)}MB`;
    const override = overrides.get(sku);
    return {
      sku,
      network: "MASHUP",
      capacityGb: offer.dataMb / 1024,
      displayName: offer.title,
      upstreamPriceMinor: offer.priceMinor,
      effectivePriceMinor: override?.priceOverrideMinor ?? offer.priceMinor,
      originalPriceMinor: null,
      isOnSale: override?.priceOverrideMinor != null && override.priceOverrideMinor < offer.priceMinor,
      agentPriceMinor: null,
      hidden: override?.hidden ?? false,
      hasOverride: Boolean(override?.hidden || override?.priceOverrideMinor != null),
      note: override?.priceOverrideMinor != null ? "Admin MashUp price" : null,
    };
  });
  return [...standardRows, ...mashupRows]
    .sort((a, b) => a.network.localeCompare(b.network) || a.capacityGb - b.capacityGb);
}
