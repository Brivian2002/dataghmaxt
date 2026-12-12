/**
 * Environment access. All supplier and gateway secrets stay server-side
 * (Technical Specification section 11.1 - never NEXT_PUBLIC_*).
 */
function str(name: string, fallback = ""): string {
  return process.env[name] || fallback;
}

export const env = {
  authSecret: str("AUTH_SECRET", "dev-only-secret-do-not-use-in-production"),
  baseUrl: str("APP_BASE_URL", "http://localhost:3000"),

  // supplier integration: "simulator" (default, deterministic fake stores) | "live"
  supplierMode: (str("SUPPLIER_MODE", "simulator") === "live" ? "live" : "simulator") as
    | "simulator"
    | "live",
  datamartBaseUrl: str("DATAMART_API_BASE_URL", ""),

  // payment: "mock" (sandbox hosted page) | "paystack"
  paymentProvider: (str("PAYMENT_PROVIDER", "mock") === "paystack" ? "paystack" : "mock") as
    | "mock"
    | "paystack",

  // fee handling (section 6.5): absorb | disclosed_customer_fee
  feeMode: (str("CHECKOUT_FEE_MODE", "absorb") === "disclosed_customer_fee"
    ? "disclosed_customer_fee"
    : "absorb") as "absorb" | "disclosed_customer_fee",

  cronSecret: str("CRON_SECRET", ""),

  supplierSimpleEnabled: str("SUPPLIER_SIMPLE_ENABLED", "true") !== "false",
  supplierFullEnabled: str("SUPPLIER_FULL_ENABLED", "true") !== "false",
  supplierSimpleWeight: Number(str("SUPPLIER_SIMPLE_WEIGHT", "50")),
  supplierFullWeight: Number(str("SUPPLIER_FULL_WEIGHT", "50")),
};

/** Resolve a secret by the env-var NAME stored on a supplier record. */
export function secretByRef(ref: string | null | undefined): string {
  if (!ref) return "";
  return process.env[ref] ?? "";
}
