/**
 * Environment access. All supplier and gateway secrets stay server-side
 * (Technical Specification section 11.1 - never NEXT_PUBLIC_*).
 */
function str(name: string, fallback = ""): string {
  return process.env[name] || fallback;
}

const production = process.env.NODE_ENV === "production";

export const env = {
  authSecret: str("AUTH_SECRET", production ? "" : "dev-only-secret-do-not-use-in-production"),
  baseUrl: str("APP_BASE_URL", production ? "" : "http://localhost:3000"),

  // Production defaults to real suppliers; simulator is for local development only.
  supplierMode: (str("SUPPLIER_MODE", production ? "live" : "simulator") === "live" ? "live" : "simulator") as
    | "simulator"
    | "live",
  datamartBaseUrl: str("DATAMART_API_BASE_URL", ""),

  // Production defaults to Paystack; mock checkout is for local development only.
  paymentProvider: (str("PAYMENT_PROVIDER", production ? "paystack" : "mock") === "paystack" ? "paystack" : "mock") as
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
