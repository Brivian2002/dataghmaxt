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
  const networkAvailability = loadTypeScript("src/lib/network-availability.ts", {});
  const stateRows = new Map([
    ["MTN", true],
    ["MASHUP", true],
  ]);
  const lookupCalls = [];
  const audits = [];
  let supplierCalls = 0;
  let mashupPurchaseCalls = 0;
  const standardOrder = { id: "order-1", network: "MTN", paymentStatus: "payment_verified", supplierStatus: "none" };
  const mashupOrder = { upstreamStatus: "none", upstreamNote: null };

  const db = {
    networkAvailabilityOverride: {
      findUnique: async ({ where, select }) => {
        assert.deepEqual(select, { forceOutOfStock: true });
        assert.equal(where.scopeKey_network.scopeKey, "global", "the switch is shared by every storefront");
        const network = where.scopeKey_network.network;
        lookupCalls.push(network);
        const forceOutOfStock = stateRows.get(network);
        return forceOutOfStock === undefined ? null : { forceOutOfStock };
      },
    },
    internalOrder: {
      findUnique: async () => standardOrder,
      update: async ({ data }) => {
        Object.assign(standardOrder, data);
        return standardOrder;
      },
    },
    fulfilmentClaim: {
      create: async () => {
        throw new Error("A held order must not claim or start fulfillment");
      },
    },
    mashupOrder: {
      findUnique: async () => ({
        id: "mashup-1",
        publicReference: "DGH-M-TEST1",
        paymentStatus: "payment_verified",
        upstreamStatus: "none",
        upstreamNote: null,
        recipient: "+233240000000",
        comboCost: 123,
      }),
      update: async ({ data }) => {
        Object.assign(mashupOrder, data);
        return mashupOrder;
      },
    },
  };
  const networkAvailabilityState = loadTypeScript("src/lib/network-availability-state.ts", {
    "@/lib/db": { db },
    "@/lib/network-availability": networkAvailability,
  });
  const routing = loadTypeScript("src/lib/routing.ts", {
    "node:crypto": require("node:crypto"),
    "@/lib/db": { db },
    "@/lib/suppliers": {
      getAdapterFor: () => ({ placeOrder: async () => { supplierCalls += 1; } }),
      peekRate: () => true,
      tryConsumeRate: () => true,
    },
    "@/lib/state": {
      ATTEMPT_STATUS: { SUBMITTED: "submitted" },
      PAYMENT_STATUS: { PAYMENT_VERIFIED: "payment_verified", REFUND_PENDING: "refund_pending" },
      SUPPLIER_STATUS: { MANUAL_REVIEW: "manual_review" },
      newIdempotencyKey: () => "test-key",
    },
    "@/lib/phone": { UPSTREAM_NETWORK: {} },
    "@/lib/money": { marginMinor: () => 0 },
    "@/lib/network-availability-state": networkAvailabilityState,
    "@/lib/audit": { writeAudit: async (entry) => audits.push(entry) },
    "@/lib/current-store": { getCurrentStoreProduct: async () => null },
  });
  const mashup = loadTypeScript("src/lib/mashup.ts", {
    "@/lib/db": { db },
    "@/lib/datamart": {
      developerMashupPurchase: async () => { mashupPurchaseCalls += 1; return { ok: true, data: {} }; },
      localPhone: (value) => value,
    },
    "@/lib/state": { PAYMENT_STATUS: { PAYMENT_VERIFIED: "payment_verified" } },
    "@/lib/audit": { writeAudit: async (entry) => audits.push(entry) },
    "@/lib/network-availability-state": networkAvailabilityState,
    "@/lib/current-store": { fetchMashupPackages: async () => [] },
  });

  assert.equal(await networkAvailabilityState.isNetworkForcedOutOfStock("MTN"), true);
  assert.equal(await networkAvailabilityState.isNetworkForcedOutOfStock("MASHUP"), true);
  assert.equal(await networkAvailabilityState.isNetworkForcedOutOfStock("TELECEL"), false, "a missing override stays OFF and follows provider inventory");
  assert.equal(await networkAvailabilityState.isNetworkForcedOutOfStock("AIRTELTIGO"), false);

  const standardResult = await routing.fulfilPaidOrder("order-1");
  assert.deepEqual(standardResult, { outcome: "manual_review", reason: "The global MTN switch is ON; delivery is held for manual review" });
  assert.equal(standardOrder.supplierStatus, "manual_review");
  assert.equal(supplierCalls, 0, "no standard bundle supplier request is made while its switch is ON");
  stateRows.delete("MTN");
  const repeatedStandardResult = await routing.fulfilPaidOrder("order-1");
  assert.deepEqual(repeatedStandardResult, { outcome: "skipped", reason: "Order is held for manual review" });
  assert.equal(supplierCalls, 0, "clearing the switch does not silently release an already-held paid order");

  const mashupResult = await mashup.dispatchMashupOrder("mashup-1");
  assert.deepEqual(mashupResult, { dispatched: false, detail: "The global MashUp switch is ON; delivery is held for manual review" });
  assert.equal(mashupOrder.upstreamStatus, "manual_review");
  assert.match(mashupOrder.upstreamNote, /global MashUp switch is ON/);
  assert.equal(mashupPurchaseCalls, 0, "no MashUp purchase request is made while its switch is ON");

  assert.deepEqual(lookupCalls, ["MTN", "MASHUP", "TELECEL", "AIRTELTIGO", "MTN", "MASHUP"]);
  assert.equal(audits.filter((entry) => entry.action === "order.fulfilment.network_switch_hold").length, 1);
  assert.equal(audits.filter((entry) => entry.action === "mashup.dispatch.network_switch_hold").length, 1);
  console.log("PASS: switches hold standard paid-order fulfillment (also used by bulk children) and MashUp dispatch");
  console.log("NOTE: this does not revoke hosted checkout URLs or prevent payment capture.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
