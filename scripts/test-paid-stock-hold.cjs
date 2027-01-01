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
  let currentStandardProduct = null;
  let claimAttempts = 0;
  const standardUpdates = [];
  const standardAudits = [];
  const standardOrder = {
    id: "order-1",
    sku: "MTN-1GB",
    network: "MTN",
    resellerId: "reseller-1",
    paymentStatus: "payment_verified",
    supplierStatus: "none",
  };
  const routingDb = {
    internalOrder: {
      findUnique: async () => ({ ...standardOrder }),
      update: async (input) => { standardUpdates.push(input); return input; },
    },
    fulfilmentClaim: {
      create: async () => { claimAttempts += 1; throw new Error("claim sentinel"); },
    },
  };
  const routing = loadTypeScript("src/lib/routing.ts", {
    "node:crypto": require("node:crypto"),
    "@/lib/db": { db: routingDb },
    "@/lib/suppliers": { getAdapterFor: () => null, peekRate: () => true, tryConsumeRate: () => true },
    "@/lib/state": {
      ATTEMPT_STATUS: {},
      PAYMENT_STATUS: { PAYMENT_VERIFIED: "payment_verified" },
      SUPPLIER_STATUS: { MANUAL_REVIEW: "manual_review" },
      newIdempotencyKey: () => "unused",
    },
    "@/lib/phone": { UPSTREAM_NETWORK: {} },
    "@/lib/money": { marginMinor: () => 0 },
    "@/lib/network-availability-state": { isNetworkForcedOutOfStock: async () => false },
    "@/lib/audit": { writeAudit: async (entry) => { standardAudits.push(entry); } },
    "@/lib/current-store": {
      getCurrentStoreProduct: async (sku, options) => {
        assert.equal(sku, "MTN-1GB");
        assert.deepEqual(options, { requireFreshStock: true, resellerId: "reseller-1" });
        return currentStandardProduct;
      },
    },
  });

  const heldStandard = await routing.fulfilPaidOrder("order-1");
  assert.equal(heldStandard.outcome, "manual_review", "a paid standard order with unavailable fresh SKU stock is held");
  assert.equal(standardUpdates[0].data.supplierStatus, "manual_review");
  assert.equal(standardAudits[0].action, "order.fulfilment.bundle_stock_hold");
  assert.equal(claimAttempts, 0, "the supplier fulfilment claim is not created for a bundle that failed the fresh stock check");

  currentStandardProduct = { sku: "MTN-1GB", availability: "available" };
  const availableStandard = await routing.fulfilPaidOrder("order-1");
  assert.equal(availableStandard.outcome, "skipped", "a currently available bundle passes the new gate and continues into normal fulfilment");
  assert.equal(claimAttempts, 1);
  assert.equal(standardUpdates.length, 1, "available inventory does not write a manual-review hold");

  if (!globalThis.crypto) globalThis.crypto = require("node:crypto").webcrypto;
  let currentMashupOffers = [];
  let mashupClaimAttempts = 0;
  let mashupPurchases = 0;
  const mashupUpdates = [];
  const mashupAudits = [];
  const mashupOrder = {
    id: "mashup-1",
    publicReference: "DGH-M-TEST01",
    recipient: "+233240000000",
    resellerId: null,
    paymentStatus: "payment_verified",
    upstreamStatus: "none",
    upstreamNote: null,
    dataMb: 1024,
    comboCost: 10,
  };
  const mashupDb = {
    mashupOrder: {
      findUnique: async () => ({ ...mashupOrder }),
      update: async (input) => { mashupUpdates.push(input); return input; },
      updateMany: async () => { mashupClaimAttempts += 1; return { count: 0 }; },
    },
  };
  const mashup = loadTypeScript("src/lib/mashup.ts", {
    "@/lib/db": { db: mashupDb },
    "@/lib/datamart": {
      developerMashupPurchase: async () => { mashupPurchases += 1; return { ok: true, data: {} }; },
      localPhone: (value) => value,
    },
    "@/lib/state": { PAYMENT_STATUS: { PAYMENT_VERIFIED: "payment_verified" } },
    "@/lib/audit": { writeAudit: async (entry) => { mashupAudits.push(entry); } },
    "@/lib/network-availability-state": { isNetworkForcedOutOfStock: async () => false },
    "@/lib/current-store": {
      fetchMashupPackages: async (options) => {
        assert.deepEqual(options, { resellerId: null });
        return currentMashupOffers;
      },
    },
  });

  const heldMashup = await mashup.dispatchMashupOrder("mashup-1");
  assert.equal(heldMashup.dispatched, false, "a paid MashUp order is held when its exact package is absent from the fresh feed");
  assert.equal(mashupUpdates[0].data.upstreamStatus, "manual_review");
  assert.equal(mashupAudits[0].action, "mashup.dispatch.bundle_stock_hold");
  assert.equal(mashupClaimAttempts, 0, "MashUp dispatch is not claimed when the exact package is unavailable");
  assert.equal(mashupPurchases, 0, "the provider purchase API is not called for an unavailable package");

  currentMashupOffers = [{ dataMb: 1024, comboCost: 10 }];
  const availableMashup = await mashup.dispatchMashupOrder("mashup-1");
  assert.equal(availableMashup.detail, "dispatch already in progress", "a matching live package passes the new gate");
  assert.equal(mashupClaimAttempts, 1);
  assert.equal(mashupPurchases, 0, "the test claim sentinel prevents a provider call");

  console.log("PASS: paid standard and MashUp orders with unavailable exact bundles are held before supplier dispatch");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
