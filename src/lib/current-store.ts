import { db } from "@/lib/db";
import { cleanCediText } from "@/lib/money";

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
    base: (process.env.DATAMART_PUBLIC_API_BASE_URL ?? process.env.DATAMART_API_BASE_URL ?? DEFAULT_PUBLIC_API_BASE).replace(/\/$/, ""),
    slug: process.env.DATAMART_PUBLIC_STORE_SLUG ?? DEFAULT_STORE_SLUG,
  };
}

async function fetchJson(url: string): Promise<Record<string, unknown> | null> {
  try {
    const response = await fetch(url, {
      cache: "no-store",
      headers: { Accept: "application/json", "User-Agent": UPSTREAM_USER_AGENT },
      signal: AbortSignal.timeout(12000),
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

/**
 * Fallback MashUp catalogue from the synced database rows (refreshed by every
 * build via prisma/sync-simple.mjs and on demand via Admin > Suppliers > Sync
 * catalogue). Served when the live mashup feed cannot be reached from this
 * runtime, so the homepage, /buy and reseller storefronts never render an
 * empty MashUp tab because one upstream fetch failed. comboCost travels with
 * the row so online checkout can dispatch through the documented API.
 */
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

async function syncedMashupFallback(): Promise<MashupPackage[]> {
  try {
    const rows = await db.mashupOffer.findMany({
      where: { isActive: true },
      orderBy: { dataMb: "asc" },
    });
    return rows.map((r) => ({
      // Older synced rows may still carry upstream cedi symbols (e.g.
      // "MTN MashUp \u20b510") - always render plain GHC text instead.
      title: cleanCediText(r.title),
      priceMinor: r.priceMinor,
      comboCost: r.comboCost > 0 ? r.comboCost : undefined,
      dataMb: r.dataMb,
      onnetMinutes: r.onnetMinutes,
      offnetMinutes: r.offnetMinutes,
      sms: r.sms,
      validityDays: r.validityDays,
    }));
  } catch (e) {
    console.error("[current-store] mashup fallback lookup failed:", e instanceof Error ? e.message : e);
    return [];
  }
}

export async function fetchMashupPackages(): Promise<MashupPackage[]> {
  const { base, slug } = settings();
  const body = await fetchJson(`${base}/agent-stores/stores/${encodeURIComponent(slug)}/mashup`);
  const data = dataObject(body);
  const rows = Array.isArray(data?.products) ? data.products as Array<Record<string, unknown>> : [];
  if (body?.status !== "success" || data?.available !== true) return applyMashupOverrides(await syncedMashupFallback());
  const parsed = rows.flatMap((row) => {
    const price = Number(row.sellingPrice);
    const dataMb = Number(row.mb);
    if (row.isActive === false || !Number.isFinite(price) || price <= 0 || !Number.isFinite(dataMb) || dataMb <= 0) return [];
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
  return applyMashupOverrides(parsed.length ? parsed : await syncedMashupFallback());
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
      where: { isActive: true },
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
      where: { canonicalSku: sku, availability: "available", supplier: { enabled: true } },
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

export async function getStorefrontCatalogue(): Promise<StorefrontProduct[]> {
  const [live, overrides] = await Promise.all([fetchCurrentStoreProducts(), overrideMap()]);
  if (live && live.length > 0) {
    return live
      .filter((p) => p.availability === "available")
      .map(({ costMinor: _costMinor, upstreamProductId: _upstreamProductId, priceSource: _priceSource, availability: _availability, ...product }) => product)
      .map((p) => applyOverride(p, overrides.get(p.sku)))
      .filter((p): p is StorefrontProduct => p !== null);
  }
  // Live customer-store feed unreachable or empty from this runtime -
  // serve the synced catalogue instead of an empty page.
  const fallback = await syncedCatalogueFallback();
  return fallback
    .map((p) => applyOverride(p, overrides.get(p.sku)))
    .filter((p): p is StorefrontProduct => p !== null);
}

export async function getCurrentStoreProduct(sku: string): Promise<CurrentStoreProduct | null> {
  const [products, overrides] = await Promise.all([fetchCurrentStoreProducts(), overrideMap()]);
  const live = products?.find((p) => p.sku === sku && p.availability === "available");
  if (live) {
    const override = overrides.get(sku);
    if (override?.hidden) return null;
    if (override?.priceOverrideMinor != null && override.priceOverrideMinor > 0) {
      return { ...live, priceMinor: Math.round(override.priceOverrideMinor) };
    }
    return live;
  }
  const fallback = await syncedProductFallback(sku);
  if (!fallback) return null;
  const override = overrides.get(sku);
  if (override?.hidden) return null;
  if (override?.priceOverrideMinor != null && override.priceOverrideMinor > 0) {
    return { ...fallback, priceMinor: Math.round(override.priceOverrideMinor) };
  }
  return fallback;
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
