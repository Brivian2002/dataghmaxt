const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function loadTypeScript(relativePath, db = {}) {
  const source = fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  const localRequire = (name) => {
    if (name === "@/lib/db") return { db };
    throw new Error(`Unexpected module dependency in test: ${name}`);
  };
  new Function("require", "module", "exports", compiled)(localRequire, module, module.exports);
  return module.exports;
}

function matches(value, filter) {
  if (filter === undefined) return true;
  if (typeof filter === "string") return value === filter;
  if (filter?.startsWith !== undefined) return typeof value === "string" && value.startsWith(filter.startsWith);
  if (filter?.not?.startsWith !== undefined) return typeof value === "string" && !value.startsWith(filter.not.startsWith);
  return true;
}

function createTx({ orders = [], resellers = [], resellerRows = [], platformRows = [] } = {}) {
  const state = {
    orders: new Map(orders.map((row) => [row.id, row])),
    resellers: new Map(resellers.map((row) => [row.id, row])),
    resellerRows: [...resellerRows],
    platformRows: [...platformRows],
  };
  const tx = {
    internalOrder: {
      findUnique: async ({ where }) => state.orders.get(where.id) ?? null,
    },
    reseller: {
      findUnique: async ({ where }) => state.resellers.get(where.id) ?? null,
    },
    resellerEarningsLedger: {
      findFirst: async ({ where }) => state.resellerRows.find((row) =>
        row.resellerId === where.resellerId
        && (where.orderId === undefined || row.orderId === where.orderId)
        && matches(row.reference, where.reference)
        && (where.creditMinor?.gt === undefined || row.creditMinor > where.creditMinor.gt)
      ) ?? null,
      create: async ({ data }) => {
        const row = { id: `re-${state.resellerRows.length + 1}`, ...data };
        state.resellerRows.push(row);
        return row;
      },
    },
    platformLedgerEntry: {
      findFirst: async ({ where }) => state.platformRows.find((row) =>
        (where.orderId === undefined || row.orderId === where.orderId)
        && (where.entryType === undefined || row.entryType === where.entryType)
        && matches(row.reference, where.reference)
      ) ?? null,
      create: async ({ data }) => {
        const row = { id: `pl-${state.platformRows.length + 1}`, ...data };
        state.platformRows.push(row);
        return row;
      },
    },
  };
  return { tx, state };
}

async function main() {
  const profit = loadTypeScript("src/lib/profit.ts");
  const finance = loadTypeScript("src/lib/finance.ts");

  assert.equal(profit.resolveResellerCreditMinor(1400, 1000, 500), 400, "reseller earns only customer markup");
  assert.equal(profit.resolveResellerCreditMinor(1000, 1000, 500), 50, "base-priced referral uses configured commission");
  assert.equal(profit.resolveResellerCreditMinor(900, 1000, 500), 0, "below-base sale never creates reseller profit");
  assert.equal(profit.resolveResellerCreditMinor(1400, null, 500), 70, "legacy order uses configured commission");

  const { tx, state } = createTx({
    orders: [{ id: "ord-1", resellerId: "child", paymentStatus: "payment_verified", supplierStatus: "completed" }],
    resellers: [{ id: "child", commissionBp: 500, parentResellerId: null }],
  });
  const input = { resellerId: "child", reference: "YD-1", sellingPriceMinor: 1400, basePriceMinor: 1000, orderId: "ord-1" };
  const first = await profit.creditResellerForSaleTx(tx, input);
  assert.equal(first.resellerCreditMinor, 400);
  assert.equal(first.credited, true);
  assert.equal(state.resellerRows.length, 1);
  assert.equal(state.platformRows.length, 1);
  assert.equal(state.resellerRows[0].creditMinor, 400);
  assert.equal(state.platformRows[0].amountMinor, -400, "platform side offsets the reseller share exactly once");

  const second = await profit.creditResellerForSaleTx(tx, input);
  assert.equal(second.credited, false, "retry is idempotent");
  assert.equal(state.resellerRows.length, 1);
  assert.equal(state.platformRows.length, 1);

  const money = finance.computeOrderMoney(
    { sellingPriceMinor: 1400, basePriceMinor: 1000, costPriceMinor: 700 },
    [
      { entryType: "sale", amountMinor: 1400 },
      { entryType: "supplier_cost", amountMinor: -700 },
      { entryType: "gateway_fee", amountMinor: -45 },
      { entryType: "commission", amountMinor: -400 },
    ],
  );
  assert.equal(money.resellerProfitMinor, 400);
  assert.equal(money.adminProfitMinor, 255, "admin retains base margin net of cost, fee and reseller share");
  assert.equal(money.adminProfitMinor + money.resellerProfitMinor, 655, "shares sum to sale less cost and fee without double counting");

  const hierarchy = createTx({
    orders: [{ id: "ord-parent", resellerId: "child", paymentStatus: "payment_verified", supplierStatus: "completed" }],
    resellers: [
      { id: "child", commissionBp: 500, parentResellerId: "parent" },
      { id: "parent", status: "active", subAgentOverrideBp: 2500 },
    ],
  });
  const hierarchyResult = await profit.creditResellerForSaleTx(hierarchy.tx, { ...input, orderId: "ord-parent", reference: "YD-PARENT" });
  assert.equal(hierarchyResult.resellerCreditMinor, 400);
  assert.equal(hierarchyResult.parentCreditMinor, 100);
  assert.deepEqual(hierarchy.state.resellerRows.map((row) => row.creditMinor), [400, 100]);
  assert.deepEqual(hierarchy.state.platformRows.map((row) => row.amountMinor), [-400, -100]);
  const threeWayMoney = finance.computeOrderMoney(
    { sellingPriceMinor: 1400, basePriceMinor: 1000, costPriceMinor: 700 },
    [
      { entryType: "sale", amountMinor: 1400 },
      { entryType: "supplier_cost", amountMinor: -700 },
      { entryType: "gateway_fee", amountMinor: -45 },
      { entryType: "commission", amountMinor: -400 },
      { entryType: "commission", amountMinor: -100 },
    ],
  );
  assert.equal(threeWayMoney.adminProfitMinor, 155);
  assert.equal(threeWayMoney.resellerProfitMinor, 500);
  assert.equal(threeWayMoney.adminProfitMinor + threeWayMoney.resellerProfitMinor, 655, "child, parent and admin shares reconcile once to sale less costs");

  const partial = createTx({
    orders: [{ id: "ord-partial", resellerId: "child", paymentStatus: "payment_verified", supplierStatus: "completed" }],
    resellers: [{ id: "child", commissionBp: 500, parentResellerId: null }],
    platformRows: [{ id: "legacy-pl", orderId: "ord-partial", entryType: "commission", amountMinor: -250, reference: "legacy-ref" }],
  });
  await profit.creditResellerForSaleTx(partial.tx, { ...input, orderId: "ord-partial", reference: "YD-PARTIAL" });
  assert.equal(partial.state.resellerRows.length, 1, "repair restores the missing reseller counterpart");
  assert.equal(partial.state.resellerRows[0].creditMinor, 250, "repair preserves the already-posted platform allocation");
  assert.equal(partial.state.platformRows.length, 1, "repair does not duplicate the admin commission entry");

  const resellerOnly = createTx({
    orders: [{ id: "ord-reseller-only", resellerId: "child", paymentStatus: "payment_verified", supplierStatus: "completed" }],
    resellers: [{ id: "child", commissionBp: 500, parentResellerId: null }],
    resellerRows: [{ id: "legacy-re", resellerId: "child", orderId: "ord-reseller-only", creditMinor: 300, debitMinor: 0, status: "available", reference: "YD-OLD" }],
  });
  await profit.creditResellerForSaleTx(resellerOnly.tx, { ...input, orderId: "ord-reseller-only", reference: "YD-OLD" });
  assert.equal(resellerOnly.state.resellerRows.length, 1, "repair does not double-credit reseller");
  assert.equal(resellerOnly.state.platformRows.length, 1, "repair restores missing admin commission counterpart");
  assert.equal(resellerOnly.state.platformRows[0].amountMinor, -300);

  const unfulfilled = createTx({
    orders: [{ id: "ord-pending", resellerId: "child", paymentStatus: "payment_verified", supplierStatus: "supplier_processing" }],
    resellers: [{ id: "child", commissionBp: 500, parentResellerId: null }],
  });
  const processingCredit = await profit.creditResellerForSaleTx(unfulfilled.tx, { ...input, orderId: "ord-pending" });
  assert.equal(processingCredit.credited, true, "verified payment releases profit while supplier fulfillment is still processing");
  assert.equal(unfulfilled.state.resellerRows[0].creditMinor, 400);
  assert.equal(unfulfilled.state.resellerRows[0].status, "available");
  assert.equal(unfulfilled.state.platformRows[0].amountMinor, -400);

  const balance = await profit.resellerAvailableBalanceMinor("parent", {
    internalOrder: { findMany: async ({ where }) => {
      assert.equal(where.paymentStatus, "payment_verified");
      assert.deepEqual(where.id.in, ["child-order", "unfulfilled-child-order"]);
      // The parent does not own these InternalOrders; both verified sales count even if one is processing.
      return [{ id: "child-order" }, { id: "unfulfilled-child-order" }];
    } },
    resellerEarningsLedger: {
      findMany: async () => [
        { orderId: "child-order", creditMinor: 100, debitMinor: 0, status: "available" },
        { orderId: "unfulfilled-child-order", creditMinor: 500, debitMinor: 0, status: "available" },
      ],
      aggregate: async ({ where }) => where.orderId === null
        ? { _sum: { creditMinor: 50, debitMinor: 0 } }
        : { _sum: { creditMinor: 0, debitMinor: 0 } },
    },
    withdrawalRequest: { aggregate: async () => ({ _sum: { amountMinor: 25 } }) },
    adminPayout: { aggregate: async () => ({ _sum: { amountMinor: 0 } }) },
  });
  assert.equal(balance, 625, "verified supplier-processing credits are available and held withdrawal requests are deducted");

  console.log("Profit ledger tests passed: split shares, retry recovery, idempotency, immediate verified-payment release, and available balance.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
