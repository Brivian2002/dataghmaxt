const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

function loadTypeScript(relativePath) {
  const source = fs.readFileSync(path.join(__dirname, "..", relativePath), "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const module = { exports: {} };
  new Function("require", "module", "exports", compiled)((name) => {
    throw new Error(`Unexpected module dependency in test: ${name}`);
  }, module, module.exports);
  return module.exports;
}

const { reviewActionState } = loadTypeScript("src/lib/buy-flow-state.ts");

const unavailable = reviewActionState({
  bundleUnavailable: true,
  busy: false,
  phoneLength: 12,
  hasSelection: true,
  compact: true,
  priceLabel: "GHS 4.89",
});
assert.equal(unavailable.disabled, true);
assert.equal(unavailable.label, "Refresh offers to continue");
assert.doesNotMatch(unavailable.label, /^Review\b/);

const available = reviewActionState({
  bundleUnavailable: false,
  busy: false,
  phoneLength: 12,
  hasSelection: true,
  compact: true,
  priceLabel: "GHS 4.89",
});
assert.equal(available.disabled, false);
assert.equal(available.label, "Review GHS 4.89");

const incomplete = reviewActionState({
  bundleUnavailable: false,
  busy: false,
  phoneLength: 8,
  hasSelection: true,
  compact: true,
  priceLabel: "GHS 4.89",
});
assert.equal(incomplete.disabled, true, "the existing recipient/payment gate remains active");
assert.equal(incomplete.label, "Review GHS 4.89");

const checking = reviewActionState({
  bundleUnavailable: false,
  busy: true,
  phoneLength: 12,
  hasSelection: true,
  compact: false,
});
assert.equal(checking.disabled, true);
assert.equal(checking.label, "Checking…");

console.log("PASS: unavailable bundle removes Review action while preserving recipient/payment gates");
