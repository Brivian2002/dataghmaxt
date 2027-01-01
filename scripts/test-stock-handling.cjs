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
    error: "We couldn't confirm this bundle is available right now. Refresh the offers and try again.",
    status: 409,
    code: "bundle_out_of_stock",
  });
  assert.equal(availability.unavailableBundleMessage("MTN"), "We couldn't confirm this bundle is available right now. Refresh the offers and try again.");
  assert.equal(availability.unavailableBundleMessage("AIRTELTIGO"), "We couldn't confirm this bundle is available right now. Refresh the offers and try again.");
  assert.doesNotMatch(availability.unavailableBundleMessage("MTN"), /out of stock/i, "the UI copy does not assert stock is definitely exhausted");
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
  let quoteCalls = 0;
  const quoteRoute = loadTypeScript("src/app/api/checkout/quote/route.ts", {
    "next/server": {},
    "@/lib/api": {
      err: (error, status, code) => ({ error, status, code }),
      ok: (value, status) => ({ value, status }),
      readJson: async () => ({ sku: "MTN-1GB", phone: "0240000000" }),
      withPublic: (handler) => handler,
    },
    "@/lib/db": { db: { product: { findUnique: async () => ({ sku: "MTN-1GB", network: "MTN", isActive: true }) } } },
    "@/lib/catalogue": { createQuote: async () => { quoteCalls += 1; throw new Error("Out of stock"); } },
    "@/lib/phone": { normalizeGhanaPhone: () => "+233240000000", detectNetwork: () => "MTN" },
    "@/lib/checkout-availability": availability,
    "@/lib/storefront-pricing": { activeResellerByCode: async () => null },
  });
  let paymentAdapterCalls = 0;
  const paymentRouteDb = {
    quote: { findUnique: async () => ({ id: "q1", sku: "MTN-1GB", status: "active", expiresAt: new Date(Date.now() + 60_000), product: { network: "MTN", capacityGb: 1 } }) },
    supplier: { findFirst: async () => ({ id: "simple", meta: JSON.stringify({ checkoutProvider: "current_store" }) }) },
    supplierCatalogueProduct: { findFirst: async () => ({ id: "mapping", supplierId: "simple", canonicalSku: "MTN-1GB", isActive: true, availability: "available" }) },
    customer: { upsert: async () => { throw new Error("customer write must not run after stock failure"); } },
    internalOrder: { create: async () => { throw new Error("order write must not run after stock failure"); } },
    paymentIntent: { create: async () => { throw new Error("payment intent must not run after stock failure"); } },
  };
  const checkoutRoute = loadTypeScript("src/app/api/checkout/create/route.ts", {
    "next/server": {},
    "@/lib/db": { db: paymentRouteDb },
    "@/lib/api": {
      err: (error, status, code) => ({ error, status, code }),
      ok: (value, status) => ({ value, status }),
      readJson: async () => ({ quoteId: "q1", phone: "0240000000" }),
      withPublic: (handler) => handler,
    },
    "@/lib/phone": { normalizeGhanaPhone: () => "+233240000000" },
    "@/lib/current-store": { getCurrentStoreProduct: async () => null },
    "@/lib/storefront-pricing": { activeResellerByCode: async () => null },
    "@/lib/state": { PAYMENT_STATUS: { PAYMENT_PENDING: "payment_pending" }, SUPPLIER_STATUS: { SUPPLIER_PROCESSING: "supplier_processing" } },
    "@/lib/payments": { getPaymentAdapter: () => { paymentAdapterCalls += 1; throw new Error("payment adapter must not run after stock failure"); } },
    "@/lib/env": { env: { baseUrl: "https://shop.test", datamartPublicBaseUrl: "https://api.test", datamartStoreSlug: "test-store" } },
    "@/lib/finance": { originCheckoutPath: () => "/" },
    "@/lib/checkout-availability": availability,
  });

  const previousFetch = global.fetch;
  const previousBase = process.env.DATAMART_PUBLIC_API_BASE_URL;
  const previousPrivateBase = process.env.DATAMART_API_BASE_URL;
  const previousSlug = process.env.DATAMART_PUBLIC_STORE_SLUG;
  process.env.DATAMART_PUBLIC_API_BASE_URL = "https://catalogue.test/api";
  process.env.DATAMART_API_BASE_URL = "https://api.datamartgh.shop";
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
    const normalStockFetch = global.fetch;
    const requestedUrls = [];
    global.fetch = async (url) => {
      requestedUrls.push(url);
      return { ok: true, json: async () => ({ status: "success", data: { available: true, products: [
        { isActive: true, inStock: true, sellingPrice: 10, mb: 1024, comboCost: 10 },
        { network: "YELLO", capacity: 1, guestSellingPrice: 4.89, basePrice: 3.5, isActive: true, inStock: true, _id: "live-mtn" },
      ] } }) };
    };
    delete process.env.DATAMART_PUBLIC_API_BASE_URL;
    assert.equal((await store.fetchMashupPackages()).length, 1);
    assert.equal((await store.fetchCurrentStoreProducts()).length, 1);
    assert.deepEqual(requestedUrls, [
      "https://api.datamartgh.shop/api/v1/agent-stores/stores/test-store/mashup",
      "https://api.datamartgh.shop/api/v1/agent-stores/stores/test-store/products",
    ], "runtime public feeds use the versioned public default, not the private API origin");
    const defaultEnv = loadTypeScript("src/lib/env.ts", {}).env;
    assert.equal(defaultEnv.datamartPublicBaseUrl, "https://api.datamartgh.shop/api/v1", "checkout defaults to the public versioned API");
    assert.equal(defaultEnv.datamartBaseUrl, "https://api.datamartgh.shop", "the private API setting is unchanged");
    process.env.DATAMART_PUBLIC_API_BASE_URL = "https://catalogue.test/api";
    requestedUrls.length = 0;
    assert.equal((await store.fetchMashupPackages()).length, 1);
    assert.equal(requestedUrls[0], "https://catalogue.test/api/agent-stores/stores/test-store/mashup", "an explicit public API override remains authoritative");
    assert.equal(loadTypeScript("src/lib/env.ts", {}).env.datamartPublicBaseUrl, "https://catalogue.test/api");
    global.fetch = normalStockFetch;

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
      json: async () => ({ status: "success", data: { products: [
        { network: "YELLO", capacity: 1, guestSellingPrice: 4.89, basePrice: 3.5, isActive: true, inStock: false, outOfStock: true, _id: "out-of-stock-mtn" },
      ] } }),
    });
    forceMtnOutOfStock = false;
    const itemStockOut = (await store.fetchCurrentStoreProducts()).find((product) => product.sku === "MTN-1GB");
    assert.equal(itemStockOut.availability, "unavailable", "an individually out-of-stock provider row remains unavailable with the global switch OFF");
    assert.equal(await store.getCurrentStoreProduct("MTN-1GB", { requireFreshStock: true }), null, "fresh per-item stock is rechecked before quotes and checkout");

    const quoteFailure = await quoteRoute.POST({});
    assert.equal(quoteFailure.status, 409, "a fresh-stock quote rejection is a conflict, not a valid review step");
    assert.equal(quoteFailure.code, "bundle_unavailable");
    assert.match(quoteFailure.error, /couldn't confirm/i);
    assert.doesNotMatch(quoteFailure.error, /out of stock/i);
    assert.equal(quoteCalls, 1);
    const checkoutFailure = await checkoutRoute.POST({ nextUrl: { origin: "https://shop.test" } });
    assert.equal(checkoutFailure.status, 409, "checkout-create rejects a bundle that failed the fresh stock recheck");
    assert.equal(checkoutFailure.code, "bundle_unavailable");
    assert.equal(paymentAdapterCalls, 0, "payment initialization is never reached for an unavailable bundle");

    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        status: "success",
        data: {
        available: true,
        products: [
            { inStock: true, sellingPrice: 9, mb: 512, comboCost: 9 },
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
    assert.deepEqual(mashupOffers.map((offer) => offer.dataMb), [512, 1024, 2048], "missing isActive matches build sync while explicit inactive and unavailable stock signals fail closed");
    forceMashupOutOfStock = true;
    assert.deepEqual(await store.fetchMashupPackages({ resellerId: "r1" }), [], "global MashUp ON blocks offers for reseller checkout too");
    forceMashupOutOfStock = false;
    assert.deepEqual((await store.fetchMashupPackages()).map((offer) => offer.dataMb), [512, 1024, 2048], "MashUp OFF follows provider inventory again");
    assert.equal(mashupFallbackLookups, 0, "MashUp offers never fall back to stale stock records");

    global.fetch = async () => ({
      ok: true,
      json: async () => ({
        status: "success",
        data: { available: false, products: [{ isActive: true, sellingPrice: 10, mb: 1024, comboCost: 10 }] },
      }),
    });
    assert.deepEqual(await store.fetchMashupPackages(), [], "an unavailable provider feed blocks active rows without item stock signals");

    global.fetch = async () => ({
      ok: true,
      json: async () => ({ status: "error", data: { available: true, products: [{ sellingPrice: 10, mb: 1024, comboCost: 10 }] } }),
    });
    assert.deepEqual(await store.fetchMashupPackages(), [], "an unexpected feed status fails closed even when data.available is true");

    global.fetch = async () => ({
      ok: true,
      json: async () => ({ status: "success", data: { available: true, products: { sellingPrice: 10, mb: 1024 } } }),
    });
    assert.deepEqual(await store.fetchMashupPackages(), [], "a malformed products shape fails closed");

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
    if (previousPrivateBase === undefined) delete process.env.DATAMART_API_BASE_URL;
    else process.env.DATAMART_API_BASE_URL = previousPrivateBase;
    if (previousSlug === undefined) delete process.env.DATAMART_PUBLIC_STORE_SLUG;
    else process.env.DATAMART_PUBLIC_STORE_SLUG = previousSlug;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
