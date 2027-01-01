const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function loadTypeScript(relativePath, mocks) {
  const source = fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const module = { exports: {} };
  const localRequire = (name) => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    throw new Error(`Unexpected module dependency in test: ${name}`);
  };
  new Function("require", "module", "exports", compiled)(localRequire, module, module.exports);
  return module.exports;
}

async function main() {
  const availability = loadTypeScript("src/lib/checkout-availability.ts", {});
  const networkAvailability = loadTypeScript("src/lib/network-availability.ts", {});
  assert.equal(networkAvailability.networkAvailabilityScopeKey(), "global");
  assert.equal(networkAvailability.networkAvailabilityScopeKey("reseller-1"), "global", "all resellers share the main-store setting");
  assert.equal(networkAvailability.resolveNetworkAvailability(false, null), false, "OFF follows unavailable provider status");
  assert.equal(networkAvailability.resolveNetworkAvailability(true, null), true, "OFF follows available provider status");
  assert.equal(networkAvailability.resolveNetworkAvailability(true, true), false, "ON forces out of stock despite provider availability");
  assert.equal(networkAvailability.resolveNetworkAvailability(false, true), false, "ON remains out of stock when provider is also unavailable");
  assert.equal(networkAvailability.isNetworkProductAvailable({ isActive: true, availability: "available" }, true), false, "global ON blocks active provider rows");
  assert.equal(networkAvailability.isNetworkProductAvailable({ isActive: false, availability: "unavailable" }, null), false, "inactive provider rows remain unavailable");
  assert.equal(networkAvailability.isNetworkProductAvailable({ isActive: true, availability: "unavailable" }, null), false);
  assert.equal(networkAvailability.isNetworkProductAvailable({ isActive: true, availability: "available" }, null), true);
  assert.equal(availability.isStockUnavailableMessage("Out of stock"), true);
  assert.equal(availability.isStockUnavailableMessage("Insufficient inventory"), true);
  assert.equal(availability.isStockUnavailableMessage("Payment service timed out"), false);
  assert.deepEqual(availability.checkoutInitializationFailure("Out of stock"), {
    error: "Out of stock",
    status: 409,
    code: "bundle_out_of_stock",
  });
  assert.equal(availability.unavailableBundleMessage("MTN"), "Out of stock");
  assert.equal(availability.unavailableBundleMessage("AIRTELTIGO"), "Out of stock");
  const genericFailure = availability.checkoutInitializationFailure("Payment service timed out");
  assert.equal(genericFailure.status, 502);
  assert.equal(genericFailure.code, "checkout_unavailable");
  assert.match(genericFailure.error, /secure checkout/i);
  assert.doesNotMatch(genericFailure.error, /DataMart|main-store/i);

  let fallbackLookups = 0;
  let productFindManyCalls = 0;
  let mashupFallbackLookups = 0;
  let forceMtnOutOfStock = true;
  let forceMashupOutOfStock = false;
  const db = {
    networkAvailabilityOverride: {
      findMany: async ({ where }) => {
        assert.equal(where.scopeKey, "global", "each storefront reads the shared global override");
        return [
          ...(forceMtnOutOfStock ? [{ network: "MTN", forceOutOfStock: true }] : []),
          ...(forceMashupOutOfStock ? [{ network: "MASHUP", forceOutOfStock: true }] : []),
        ];
      },
    },
    productOverride: { findMany: async () => [] },
    mashupOffer: {
      findMany: async () => {
        mashupFallbackLookups += 1;
        return [{ title: "Stale MashUp", priceMinor: 1000, comboCost: 10, dataMb: 1024 }];
      },
    },
    supplierCatalogueProduct: {
      findFirst: async () => {
        fallbackLookups += 1;
        return { upstreamProductId: "stale-product", canonicalSku: "MTN-1GB", network: "YELLO", capacityGb: 1, supplierCostMinor: 350 };
      },
    },
    product: {
      findUnique: async () => ({ sku: "MTN-1GB", network: "MTN", capacityGb: 1, displayName: "MTN 1GB Data Bundle", sellingPriceMinor: 489 }),
      findMany: async ({ where }) => {
        productFindManyCalls += 1;
        assert.deepEqual(where.supplierProducts.some, { isActive: true, availability: "available", supplier: { enabled: true } }, "cached storefront rows require an active in-stock supplier");
        return [{ sku: "MTN-1GB", network: "MTN", capacityGb: 1, displayName: "MTN 1GB Data Bundle", sellingPriceMinor: 489 }];
      },
    },
  };
  const store = loadTypeScript("src/lib/current-store.ts", {
    "@/lib/db": { db },
    "@/lib/money": { cleanCediText: (value) => value },
    "@/lib/network-availability": networkAvailability,
  });
  const productDetail = loadTypeScript("src/app/api/public/products/[sku]/route.ts", {
    "@/lib/api": { ok: (value) => ({ status: 200, value }), err: (error, status) => ({ status, error }) },
    "@/lib/current-store": store,
    "next/server": {},
  });

  const previousFetch = global.fetch;
  const previousBase = process.env.DATAMART_PUBLIC_API_BASE_URL;
  const previousSlug = process.env.DATAMART_PUBLIC_STORE_SLUG;
  process.env.DATAMART_PUBLIC_API_BASE_URL = "https://catalogue.test/api";
  process.env.DATAMART_PUBLIC_STORE_SLUG = "test-store";
  global.fetch = async () => ({
    ok: true,
    json: async () => ({
      status: "success",
      data: {
        products: [
          { network: "YELLO", capacity: 1, guestSellingPrice: 4.89, basePrice: 3.5, isActive: true, inStock: true, outOfStock: false, _id: "live-mtn" },
          { network: "AT_PREMIUM", capacity: 1, guestSellingPrice: 4.89, basePrice: 3.5, isActive: true, inStock: false, outOfStock: true, _id: "live-at" },
          { network: "AT_PREMIUM", capacity: 2, guestSellingPrice: 8.89, basePrice: 7, isActive: false, inStock: false, outOfStock: true, _id: "inactive-at" },
          { network: "TELECEL", capacity: 1, guestSellingPrice: 4.89, basePrice: 3.5, isActive: true, inStock: true, _id: "live-telecel" },
          { network: "YELLO", capacity: 2, guestSellingPrice: 8.89, basePrice: 7, isActive: true, _id: "live-unknown-stock" },
        ],
      },
    }),
  });

  try {
    const live = await store.fetchCurrentStoreProducts();
    assert.equal(live.find((product) => product.sku === "MTN-1GB").availability, "available");
    assert.equal(live.find((product) => product.sku === "AIRTELTIGO-1GB").availability, "available", "owner-confirmed active AirtelTigo inventory overrides stale provider stock flags");
    assert.equal(live.find((product) => product.sku === "AIRTELTIGO-2GB").availability, "unavailable", "inactive AirtelTigo rows remain unavailable");
    assert.equal(live.find((product) => product.sku === "MTN-2GB").availability, "unavailable", "missing inStock cannot be treated as available");

    const storefront = await store.getStorefrontCatalogue();
    assert.deepEqual(storefront.map((product) => product.network), ["AIRTELTIGO", "TELECEL"], "global ON hides available MTN from the main storefront");
    const resellerStorefront = await store.getStorefrontCatalogue({ resellerId: "r1" });
    assert.deepEqual(resellerStorefront.map((product) => product.network), ["AIRTELTIGO", "TELECEL"], "the same global ON also hides MTN from a reseller storefront");
    assert.equal(await store.getCurrentStoreProduct("MTN-1GB", { resellerId: "r1", requireFreshStock: true }), null, "global ON blocks quote and checkout product lookup for resellers");
    assert.equal(await store.getCurrentStoreProduct("AIRTELTIGO-2GB", { resellerId: "r1", requireFreshStock: true }), null, "global ON never makes inactive provider rows sellable");
    forceMtnOutOfStock = false;
    assert.deepEqual((await store.getStorefrontCatalogue({ resellerId: "r1" })).map((product) => product.network), ["AIRTELTIGO", "MTN", "TELECEL"], "OFF clears the override and returns to provider inventory for resellers");
    assert.equal(productFindManyCalls, 0, "a live catalogue never falls back to stale active database products");

    forceMtnOutOfStock = true;
    const forcedOutOfStockMtn = await store.getCurrentStoreProduct("MTN-1GB", { resellerId: "r1" });
    assert.equal(forcedOutOfStockMtn, null, "global ON does not fall back to a stale supplier mapping");
    assert.equal((await productDetail.GET({}, { params: Promise.resolve({ sku: "MTN-1GB" }) })).status, 404, "public detail cannot bypass the global block through stale DB fallback");
    assert.equal(fallbackLookups, 0);
    const confirmedTelecel = await store.getCurrentStoreProduct("TELECEL-1GB", { requireFreshStock: true });
    assert.equal(confirmedTelecel.upstreamProductId, "live-telecel", "an explicit live inStock=true signal confirms one bundle is available");

    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        status: "success",
        data: {
          available: true,
          products: [
            { isActive: true, sellingPrice: 10, mb: 1024, comboCost: 10 },
            { isActive: true, inStock: true, sellingPrice: 12, mb: 2048, comboCost: 12 },
            { isActive: true, inStock: false, sellingPrice: 14, mb: 3072, comboCost: 14 },
            { isActive: true, inStock: true, outOfStock: true, sellingPrice: 16, mb: 4096, comboCost: 16 },
            { isActive: false, inStock: true, sellingPrice: 18, mb: 5120, comboCost: 18 },
            { isActive: true, inStock: null, sellingPrice: 20, mb: 6144, comboCost: 20 },
          ],
        },
      }),
    });
    const mashupOffers = await store.fetchMashupPackages();
    assert.deepEqual(mashupOffers.map((offer) => offer.dataMb), [1024, 2048], "active offers may omit inStock only when the feed is available; explicit unavailable signals fail closed");
    forceMashupOutOfStock = true;
    assert.deepEqual(await store.fetchMashupPackages({ resellerId: "r1" }), [], "global MashUp ON blocks offers for reseller checkout too");
    forceMashupOutOfStock = false;
    assert.deepEqual((await store.fetchMashupPackages()).map((offer) => offer.dataMb), [1024, 2048], "MashUp OFF follows provider inventory again");
    assert.equal(mashupFallbackLookups, 0, "MashUp offers never fall back to stale stock records");

    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        status: "success",
        data: { available: false, products: [{ isActive: true, sellingPrice: 10, mb: 1024, comboCost: 10 }] },
      }),
    });
    assert.deepEqual(await store.fetchMashupPackages(), [], "an unavailable provider feed blocks active rows without item stock signals");

    global.fetch = async () => ({ ok: true, json: async () => ({ status: "success", data: { products: [] } }) });
    assert.deepEqual(await store.getStorefrontCatalogue(), [], "a successful empty catalogue remains empty");
    assert.equal(productFindManyCalls, 0);

    global.fetch = async () => ({ ok: false, status: 503, json: async () => ({}) });
    assert.deepEqual(await store.fetchMashupPackages(), [], "MashUp catalogue fails closed when the fresh provider feed is unreachable");
    assert.equal(mashupFallbackLookups, 0, "an unreachable MashUp feed does not expose cached stock");
    const strictFallback = await store.getCurrentStoreProduct("MTN-1GB", { requireFreshStock: true });
    assert.equal(strictFallback, null, "checkout fails closed when fresh provider stock cannot be verified");
    assert.equal(fallbackLookups, 0, "strict checkout never falls back to a stale synced mapping");
    forceMtnOutOfStock = false;
    const fallback = await store.getCurrentStoreProduct("MTN-1GB");
    assert.equal(fallback.priceSource, "synced-catalogue", "the synced mapping remains available when the live feed is unreachable");
    assert.equal(fallbackLookups, 1);
    assert.equal((await store.getStorefrontCatalogue()).length, 1, "cached storefront rows use the active, available supplier filter");

    console.log("PASS: stock-aware checkout messages and live-catalogue availability cases");
  } finally {
    global.fetch = previousFetch;
    if (previousBase === undefined) delete process.env.DATAMART_PUBLIC_API_BASE_URL;
    else process.env.DATAMART_PUBLIC_API_BASE_URL = previousBase;
    if (previousSlug === undefined) delete process.env.DATAMART_PUBLIC_STORE_SLUG;
    else process.env.DATAMART_PUBLIC_STORE_SLUG = previousSlug;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
