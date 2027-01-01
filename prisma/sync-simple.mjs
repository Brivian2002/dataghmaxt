/**
 * One-time production catalogue population for the DataMart SIMPLE store.
 * Run only with the production DATABASE_URL. The public catalogue is used so
 * displayed prices match the existing checkout that owns payment.
 * This deliberately never reads or writes FULL credentials, orders, payments,
 * customer passwords, or raw credential values to the database.
 */
import prismaClient from "@prisma/client";
import { resolveDatabaseUrl } from "./db-url.mjs";

const { PrismaClient } = prismaClient;

// A file: URL (local SQLite dev workflow) passes through unchanged.
const rawDbUrl = (process.env.DATABASE_URL ?? "").trim();
const sqliteLocal = rawDbUrl.startsWith("file:");
const resolvedUrl = resolveDatabaseUrl();
if (!resolvedUrl && !sqliteLocal) {
  console.warn("[sync-simple] WARN: no usable PostgreSQL connection string; catalogue sync skipped for this build.");
  // A build without a database must remain deployable; production environments
  // with a configured database continue through the live catalogue sync below.
  process.exit(0);
}
if (resolvedUrl) {
  process.env.DATABASE_URL = resolvedUrl.url;
}

const db = new PrismaClient();

// Hard deadline so a hung database/API connection can never stall a build.
// A catalogue miss is a soft failure (the site deploys with the existing
// catalogue), so the deadline exits 0 exactly like the error path below.
const SYNC_DEADLINE_MS = Number(process.env.SYNC_SIMPLE_DEADLINE_MS ?? 120_000);
const deadline = setTimeout(() => {
  console.warn(`[sync-simple] WARN: exceeded the ${SYNC_DEADLINE_MS / 1000}s deadline - deploying with the existing catalogue.`);
  process.exit(0);
}, SYNC_DEADLINE_MS);
deadline.unref?.();

const DEFAULT_MARKUP_PERCENT = 10;
const DEFAULT_MIN_MARGIN_MINOR = 100;
const NETWORK_LABELS = { MTN: "MTN", TELECEL: "Telecel", AIRTELTIGO: "AirtelTigo" };
const NETWORK_BY_UPSTREAM = { YELLO: "MTN", TELECEL: "TELECEL", AT_PREMIUM: "AIRTELTIGO" };

function initialRetailPriceMinor(costMinor, minMarginMinor) {
  const markupPercent = Number(process.env.PRODUCT_MARKUP_PERCENT ?? DEFAULT_MARKUP_PERCENT);
  const markupMinor = Number.isFinite(markupPercent) && markupPercent >= 0 ? Math.round((costMinor * markupPercent) / 100) : 0;
  return costMinor + Math.max(minMarginMinor, markupMinor);
}

async function fetchWithRetry(url, attempts = 3) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { "Content-Type": "application/json", "User-Agent": "DataGHmart/1.0 (+https://dataghmart.vercel.app)" },
        signal: AbortSignal.timeout(15000),
      });
      if (response.ok) return response;
      lastError = new Error(`SIMPLE products request failed with HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    if (attempt < attempts) {
      console.warn(`  SIMPLE catalogue fetch attempt ${attempt} failed (${lastError instanceof Error ? lastError.message : lastError}) - retrying...`);
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  }
  throw lastError;
}

async function fetchSimpleProducts() {
  const base = (process.env.DATAMART_PUBLIC_API_BASE_URL ?? "https://api.datamartgh.shop/api/v1").replace(/\/$/, "");
  const storeSlug = process.env.DATAMART_PUBLIC_STORE_SLUG ?? "brivian-ltd";
  const response = await fetchWithRetry(`${base}/agent-stores/stores/${encodeURIComponent(storeSlug)}/products`);
  const body = await response.json().catch(() => ({}));
  const list = Array.isArray(body?.data?.products) ? body.data.products : [];
  if (list.length === 0) throw new Error("SIMPLE products request returned an empty catalogue");

  const bySku = new Map();
  for (const raw of list) {
    const upstreamNetwork = String(raw.network ?? "").toUpperCase();
    const network = NETWORK_BY_UPSTREAM[upstreamNetwork] ?? upstreamNetwork;
    const capacityGb = Number(raw.capacity ?? raw.capacity_gb ?? 0);
    const costMinor = Math.round(Number(raw.basePrice ?? raw.price ?? raw.cost ?? 0) * 100);
    const retailPriceMinor = Math.round(Number(raw.sellingPrice ?? raw.guestSellingPrice ?? 0) * 100);
    const canonicalSku = `${network}-${capacityGb}GB`;
    if (!network || !Number.isFinite(capacityGb) || capacityGb <= 0 || !Number.isFinite(costMinor) || costMinor < 0) continue;
    const ownerConfirmedAtStock = upstreamNetwork === "AT_PREMIUM" && raw.isActive === true;
    const product = {
      upstreamProductId: String(raw._id ?? raw.id ?? raw.product_id ?? canonicalSku),
      canonicalSku,
      isActive: raw.isActive !== false,
      network: upstreamNetwork,
      capacityGb,
      costMinor,
      retailPriceMinor,
      availability: raw.isActive === false || (!ownerConfirmedAtStock && (raw.inStock !== true || raw.outOfStock === true)) ? "unavailable" : "available",
    };
    const current = bySku.get(canonicalSku);
    if (
      !current ||
      (product.availability === "available" && current.availability !== "available") ||
      (product.availability === current.availability && product.isActive && !current.isActive) ||
      (product.availability === current.availability && product.isActive === current.isActive && product.costMinor < current.costMinor)
    ) bySku.set(canonicalSku, product);
  }
  const products = [...bySku.values()];
  if (products.length === 0) throw new Error("SIMPLE products response contained no valid offers");
  return { products, store: body?.data?.store ?? null };
}

/**
 * Live MTN MashUp offers from the customer-store mashup feed (same shape as
 * src/lib/current-store.ts fetchMashupPackages). Synced so the storefront can
 * fall back to these rows when the runtime feed is unreachable. comboCost is
 * persisted so online MashUp checkout can dispatch through the documented
 * POST /mashup/purchase even from the synced fallback rows.
 */
async function fetchMashupOffers() {
  const base = (process.env.DATAMART_PUBLIC_API_BASE_URL ?? "https://api.datamartgh.shop/api/v1").replace(/\/$/, "");
  const storeSlug = process.env.DATAMART_PUBLIC_STORE_SLUG ?? "brivian-ltd";
  const response = await fetchWithRetry(`${base}/agent-stores/stores/${encodeURIComponent(storeSlug)}/mashup`);
  const body = await response.json().catch(() => ({}));
  if (body?.status !== "success" || body?.data?.available !== true) throw new Error("mashup feed unavailable");
  const rows = Array.isArray(body?.data?.products) ? body.data.products : [];
  const offers = [];
  for (const raw of rows) {
    const priceMinor = Math.round(Number(raw.sellingPrice) * 100);
    const dataMb = Number(raw.mb);
    if (raw.isActive === false || !Number.isFinite(priceMinor) || priceMinor <= 0 || !Number.isFinite(dataMb) || dataMb <= 0) continue;
    const comboCost = Number(raw.comboCost);
    offers.push({
      offerKey: `mashup-${Number.isFinite(comboCost) && comboCost > 0 ? comboCost : Math.round(dataMb)}`,
      title: `${dataMb >= 1024 ? `${(dataMb / 1024).toFixed(2)}GB` : `${dataMb}MB`} MTN MashUp`,
      priceMinor,
      comboCost: Number.isFinite(comboCost) && comboCost > 0 ? Math.round(comboCost) : 0,
      dataMb: Math.round(dataMb),
      onnetMinutes: Math.max(0, Math.round(Number(raw.onnetMins ?? 0))),
      offnetMinutes: Math.max(0, Math.round(Number(raw.offnetMins ?? 0))),
      sms: Math.max(0, Math.round(Number(raw.sms ?? 0))),
      validityDays: Math.max(1, Math.round(Number(raw.validityDays ?? 30))),
    });
  }
  if (offers.length === 0) throw new Error("mashup feed contained no valid offers");
  return offers.sort((a, b) => a.dataMb - b.dataMb);
}

async function syncMashupOffers() {
  const offers = await fetchMashupOffers();
  const syncedAt = new Date();
  for (const [sortOrder, offer] of offers.entries()) {
    const row = { ...offer, sortOrder, lastSyncedAt: syncedAt };
    await db.mashupOffer.upsert({
      where: { offerKey: offer.offerKey },
      update: row,
      create: row,
    });
  }
  await db.mashupOffer.updateMany({
    where: { offerKey: { notIn: offers.map((o) => o.offerKey) }, isActive: true },
    data: { isActive: false, lastSyncedAt: syncedAt },
  });
  console.log(`MashUp offers synced: ${offers.length} live packages.`);
}

/**
 * Secures the upstream store identity (name, description, logo, WhatsApp) in
 * the database on every build. Future updates - store branding on reseller
 * pages, support widgets, notification surfaces - read this row via
 * GET /api/public/store-profile instead of re-fetching the upstream feed.
 */
async function syncStoreProfile(storeSlug, store) {
  if (!store || typeof store !== "object") throw new Error("products feed carried no store profile");
  const row = {
    storeSlug,
    storeName: String(store.name ?? "DataGHmart").slice(0, 120),
    description: store.description ? String(store.description).slice(0, 500) : null,
    logoUrl: store.logo ? String(store.logo).slice(0, 500) : null,
    whatsapp: store.whatsapp ? String(store.whatsapp).replace(/[^0-9+]/g, "").slice(0, 20) : null,
    rating: Number.isFinite(Number(store.rating)) ? Number(store.rating) : null,
    expressEnabled: store.expressEnabled === true,
    payload: JSON.stringify(store),
    lastSyncedAt: new Date(),
  };
  await db.storeProfile.upsert({ where: { storeSlug }, update: row, create: row });
  console.log(`Store profile secured for future updates: ${row.storeName} (${storeSlug}).`);
}

async function main() {
  const supplier = await db.supplier.findUnique({ where: { internalCode: "datamart_simple" } });
  if (!supplier) throw new Error("SIMPLE supplier registry row is missing; run bootstrap first");

  const storeSlug = process.env.DATAMART_PUBLIC_STORE_SLUG ?? "brivian-ltd";
  const { products, store } = await fetchSimpleProducts();
  const routingConfig = await db.routingConfig.findFirst({ orderBy: { updatedAt: "desc" } });
  const minMarginMinor = routingConfig?.minMarginMinor ?? DEFAULT_MIN_MARGIN_MINOR;
  const syncedAt = new Date();
  let created = 0;
  let updated = 0;

  for (const [sortOrder, product] of products.entries()) {
    const existing = await db.product.findUnique({ where: { sku: product.canonicalSku } });
    await db.product.upsert({
      where: { sku: product.canonicalSku },
      update: {
        sellingPriceMinor: product.retailPriceMinor > 0 ? product.retailPriceMinor : initialRetailPriceMinor(product.costMinor, minMarginMinor),
        isActive: product.availability === "available",
        sortOrder,
        lastSyncedAt: syncedAt,
      },
      create: {
        sku: product.canonicalSku,
        network: product.canonicalSku.slice(0, product.canonicalSku.lastIndexOf("-")),
        capacityGb: product.capacityGb,
        displayName: `${NETWORK_LABELS[product.canonicalSku.slice(0, product.canonicalSku.lastIndexOf("-"))] ?? product.network} ${product.capacityGb}GB Data Bundle`,
        sellingPriceMinor: product.retailPriceMinor > 0 ? product.retailPriceMinor : initialRetailPriceMinor(product.costMinor, minMarginMinor),
        isActive: product.availability === "available",
        sortOrder,
        lastSyncedAt: syncedAt,
      },
    });
    if (existing) updated += 1; else created += 1;

    await db.supplierCatalogueProduct.upsert({
      where: { supplierId_canonicalSku: { supplierId: supplier.id, canonicalSku: product.canonicalSku } },
      update: {
        upstreamProductId: product.upstreamProductId,
        network: product.network,
        capacityGb: product.capacityGb,
        supplierCostMinor: product.costMinor,
        isActive: product.isActive,
        availability: product.availability,
        syncedAt,
      },
      create: {
        supplierId: supplier.id,
        upstreamProductId: product.upstreamProductId,
        canonicalSku: product.canonicalSku,
        network: product.network,
        capacityGb: product.capacityGb,
        supplierCostMinor: product.costMinor,
        isActive: product.isActive,
        availability: product.availability,
        syncedAt,
      },
    });
  }

  await db.supplierCatalogueProduct.updateMany({
    where: { supplierId: supplier.id, canonicalSku: { notIn: products.map((p) => p.canonicalSku) } },
    data: { isActive: false, availability: "unavailable", syncedAt },
  });
  // Existing non-SIMPLE rows predate the active flag. Preserve only their
  // already-available offers as active; unavailable rows stay fail-closed until
  // that supplier is explicitly synced again.
  await db.supplierCatalogueProduct.updateMany({
    where: { supplierId: { not: supplier.id }, availability: "available", isActive: false },
    data: { isActive: true },
  });
  await db.supplier.update({ where: { id: supplier.id }, data: { healthStatus: "healthy", lastHealthyAt: syncedAt } });
  console.log(`SIMPLE catalogue synced: ${products.length} offers (${created} products created, ${updated} products preserved).`);

  // Soft-failure block: a mashup sync miss never blocks the catalogue sync.
  try {
    await syncMashupOffers();
  } catch (error) {
    console.error("[sync-simple] WARN: MashUp sync skipped -", error instanceof Error ? error.message : error);
  }

  // Soft-failure block: securing the store profile never blocks a deployment.
  try {
    await syncStoreProfile(storeSlug, store);
  } catch (error) {
    console.error("[sync-simple] WARN: store profile sync skipped -", error instanceof Error ? error.message : error);
  }
}

main().catch((error) => {
  // Soft failure: a transient upstream/API outage must never block a deployment.
  // The catalogue also refreshes on every subsequent build and on demand via
  // Admin > Suppliers > Sync catalogue.
  console.error("[sync-simple] WARN: catalogue sync skipped -", error instanceof Error ? error.message : error);
  console.error("[sync-simple] The site will deploy with the existing catalogue; re-run this step or sync from the admin panel.");
}).finally(() => {
  clearTimeout(deadline);
  return db.$disconnect();
});
