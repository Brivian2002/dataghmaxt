const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function loadTypeScript(relativePath, mocks) {
  const source = fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  const localRequire = (name) => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    throw new Error(`Unexpected module dependency in test: ${name}`);
  };
  new Function("require", "module", "exports", compiled)(localRequire, module, module.exports);
  return module.exports;
}

function createHarness(seeds) {
  const intents = seeds.map((seed, index) => ({
    id: seed.id ?? `intent-${index + 1}`,
    internalOrderId: seed.order.id,
    provider: "datamart_store",
    providerReference: seed.reference ?? `MOCK-REF-${index + 1}`,
    amountMinor: seed.amountMinor ?? 500,
    status: "payment_pending",
    order: {
      sellingPriceMinor: seed.amountMinor ?? 500,
      basePriceMinor: null,
      costPriceMinor: null,
      sku: "MOCK-SKU",
      ...seed.order,
    },
    createdAt: new Date(Date.UTC(2026, 0, 1, 0, index)),
  }));
  const ledger = [];
  const audits = [];
  const orders = new Map(intents.map((intent) => [intent.order.id, intent.order]));

  const tx = {
    paymentIntent: {
      updateMany: async ({ where, data }) => {
        const row = intents.find((item) => item.id === where.id);
        if (!row || !where.status.in.includes(row.status)) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
    },
    internalOrder: {
      updateMany: async ({ where, data }) => {
        const row = orders.get(where.id);
        if (!row || !where.paymentStatus.in.includes(row.paymentStatus)) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
    },
    platformLedgerEntry: {
      findFirst: async ({ where }) => ledger.find((row) => row.orderId === where.orderId && row.entryType === where.entryType) ?? null,
      create: async ({ data }) => {
        const row = { id: `ledger-${ledger.length + 1}`, ...data };
        ledger.push(row);
        return row;
      },
    },
  };

  let priorTransaction = Promise.resolve();
  const db = {
    paymentIntent: {
      count: async ({ where }) => filterIntents(where).length,
      findMany: async ({ where, skip = 0, take = 100 }) => filterIntents(where).slice(skip, skip + take),
    },
    $transaction: async (callback) => {
      let release;
      const current = new Promise((resolve) => { release = resolve; });
      const previous = priorTransaction;
      priorTransaction = current;
      await previous;
      try {
        return await callback(tx);
      } finally {
        release();
      }
    },
  };

  function filterIntents(where) {
    return intents
      .filter((row) => row.provider === where.provider)
      .filter((row) => where.status.in.includes(row.status))
      .filter((row) => where.order.resellerId === null ? row.order.resellerId === null : true)
      .sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
  }

  const fetchResponses = new Map();
  const originalFetch = global.fetch;
  global.fetch = async (url, options = {}) => {
    assert.equal(options.headers["X-API-Key"], "mock-datamart-key");
    const reference = decodeURIComponent(String(url).split("/").at(-1));
    const payload = fetchResponses.get(reference);
    if (payload === undefined) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ data: { order: payload } }) };
  };

  const PAYMENT_STATUS = { PAYMENT_PENDING: "payment_pending", PAYMENT_VERIFIED: "payment_verified", AWAITING_PAYMENT: "awaiting_payment" };
  const SUPPLIER_STATUS = { COMPLETED: "completed" };
  const module = loadTypeScript("src/lib/store-transactions.ts", {
    "@/lib/db": { db },
    "@/lib/audit": { writeAudit: async (entry) => { audits.push(entry); } },
    "@/lib/state": { PAYMENT_STATUS, SUPPLIER_STATUS },
    "@/lib/profit": { creditResellerForSaleTx: async () => ({ credited: false }) },
  });

  for (const intent of intents) {
    intent.order.paymentStatus = "awaiting_payment";
    intent.order.supplierStatus = "none";
  }

  return {
    verify: module.verifyPendingMainStorePayments,
    intents,
    ledger,
    audits,
    fetchResponses,
    restoreFetch: () => { global.fetch = originalFetch; },
  };
}

function successfulOrder(reference, overrides = {}) {
  return {
    transactionId: "DATA-MAT-INTERNAL-ID",
    orderReference: reference,
    paymentStatus: "success",
    orderStatus: "completed",
    amount: 5,
    ...overrides,
  };
}

async function main() {
  const previousKey = process.env.DATAMART_SIMPLE_API_KEY;
  const previousBase = process.env.DATAMART_STORE_API_BASE_URL;
  process.env.DATAMART_SIMPLE_API_KEY = "mock-datamart-key";
  delete process.env.DATAMART_STORE_API_BASE_URL;

  try {
    {
      const h = createHarness([{ order: { id: "order-pending", publicReference: "PUBLIC-PENDING", resellerId: null } }]);
      h.fetchResponses.set("MOCK-REF-1", successfulOrder("MOCK-REF-1", { paymentStatus: "pending" }));
      const result = await h.verify(2);
      assert.equal(result.checked, 1);
      assert.equal(result.verified, 0, "delivery completion without explicit payment success is not proof");
      assert.equal(h.intents[0].status, "payment_pending");
      assert.equal(h.ledger.length, 0);
      h.restoreFetch();
    }

    {
      const h = createHarness([{ order: { id: "order-mismatch", publicReference: "PUBLIC-MISMATCH", resellerId: null } }]);
      h.fetchResponses.set("MOCK-REF-1", successfulOrder("MOCK-REF-1", { amount: 4.99 }));
      const result = await h.verify(2);
      assert.equal(result.verified, 0);
      assert.equal(h.intents[0].status, "payment_pending");
      assert.equal(h.ledger.length, 0);
      assert.equal(h.audits.filter((entry) => entry.action === "store_txn.amount_mismatch").length, 1);
      h.restoreFetch();
    }

    {
      const h = createHarness([{ order: { id: "order-reference", publicReference: "PUBLIC-REFERENCE", resellerId: null } }]);
      h.fetchResponses.set("MOCK-REF-1", successfulOrder("UNRELATED-REFERENCE"));
      const result = await h.verify(2);
      assert.equal(result.verified, 0, "a provider response for a different reference is ignored");
      assert.equal(h.intents[0].status, "payment_pending");
      assert.equal(h.ledger.length, 0);
      h.restoreFetch();
    }

    {
      const h = createHarness([{ order: { id: "order-confirmed", publicReference: "PUBLIC-CONFIRMED", resellerId: null } }]);
      h.fetchResponses.set("MOCK-REF-1", successfulOrder("MOCK-REF-1"));
      const result = await h.verify(2);
      assert.equal(result.verified, 1, "explicit success, completed delivery, matching reference, and exact amount confirm");
      assert.equal(h.intents[0].status, "payment_verified");
      assert.equal(h.intents[0].order.paymentStatus, "payment_verified");
      assert.equal(h.intents[0].order.supplierStatus, "completed");
      assert.equal(h.ledger.filter((row) => row.entryType === "sale").length, 1);
      const retry = await h.verify(2);
      assert.equal(retry.verified, 0);
      assert.equal(h.ledger.filter((row) => row.entryType === "sale").length, 1, "a repeat check does not post a duplicate sale");
      h.restoreFetch();
    }

    {
      const h = createHarness([
        { id: "main-intent", reference: "MOCK-REF-1", order: { id: "main-order", publicReference: "PUBLIC-MAIN", resellerId: null } },
        { id: "reseller-intent", reference: "MOCK-REF-2", order: { id: "reseller-order", publicReference: "PUBLIC-RESELLER", resellerId: "reseller-1" } },
      ]);
      h.fetchResponses.set("MOCK-REF-1", successfulOrder("MOCK-REF-1"));
      h.fetchResponses.set("MOCK-REF-2", successfulOrder("MOCK-REF-2"));
      const result = await h.verify(2);
      assert.equal(result.checked, 1);
      assert.equal(result.verified, 1);
      assert.equal(h.intents.find((row) => row.id === "reseller-intent").status, "payment_pending", "reseller payment flow remains out of scope");
      h.restoreFetch();
    }

    {
      const h = createHarness([{ order: { id: "order-concurrent", publicReference: "PUBLIC-CONCURRENT", resellerId: null } }]);
      h.fetchResponses.set("MOCK-REF-1", successfulOrder("MOCK-REF-1"));
      const results = await Promise.all([h.verify(2), h.verify(2)]);
      assert.equal(results.reduce((sum, row) => sum + row.verified, 0), 1, "concurrent retries claim the payment once");
      assert.equal(h.ledger.filter((row) => row.entryType === "sale").length, 1);
      h.restoreFetch();
    }

    console.log("PASS: main-store DataMat auto-verification mock cases");
  } finally {
    if (previousKey === undefined) delete process.env.DATAMART_SIMPLE_API_KEY;
    else process.env.DATAMART_SIMPLE_API_KEY = previousKey;
    if (previousBase === undefined) delete process.env.DATAMART_STORE_API_BASE_URL;
    else process.env.DATAMART_STORE_API_BASE_URL = previousBase;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
