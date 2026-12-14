/**
 * One-time production catalogue population for the DataMart SIMPLE store.
 * Run only with the production DATABASE_URL. The public catalogue is used so
 * displayed prices match the existing checkout that owns payment.
 * This deliberately never reads or writes FULL credentials, orders, payments,
 * customer passwords, or raw credential values to the database.
 */
import { PrismaClient } from "@prisma/client";

if (process.env.DATABASE_URL) {
  const databaseUrl = new URL(process.env.DATABASE_URL);
  if (databaseUrl.hostname.toLowerCase().endsWith(".pooler.supabase.com")) {
    databaseUrl.searchParams.set("pgbouncer", "true");
    process.env.DATABASE_URL = databaseUrl.toString();
  }
}

const db = new PrismaClient();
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
        headers: { "Content-Type": "application/json" },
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
    const product = {
      upstreamProductId: String(raw._id ?? raw.id ?? raw.product_id ?? canonicalSku),
      canonicalSku,
      network: upstreamNetwork,
      capacityGb,
      costMinor,
      retailPriceMinor,
      availability: raw.isActive === false || raw.inStock === false ? "unavailable" : "available",
    };
    const current = bySku.get(canonicalSku);
    if (!current || product.costMinor < current.costMinor) bySku.set(canonicalSku, product);
  }
  const products = [...bySku.values()];
  if (products.length === 0) throw new Error("SIMPLE products response contained no valid offers");
  return products;
}

async function main() {
  const supplier = await db.supplier.findUnique({ where: { internalCode: "datamart_simple" } });
  if (!supplier) throw new Error("SIMPLE supplier registry row is missing; run bootstrap first");

  const products = await fetchSimpleProducts();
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
        availability: product.availability,
        syncedAt,
      },
    });
  }

  await db.supplierCatalogueProduct.updateMany({
    where: { supplierId: supplier.id, canonicalSku: { notIn: products.map((p) => p.canonicalSku) } },
    data: { availability: "unavailable", syncedAt },
  });
  await db.supplier.update({ where: { id: supplier.id }, data: { healthStatus: "healthy", lastHealthyAt: syncedAt } });
  console.log(`SIMPLE catalogue synced: ${products.length} offers (${created} products created, ${updated} products preserved).`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}).finally(() => db.$disconnect());
