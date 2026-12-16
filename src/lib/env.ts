/**
 * Environment access. All supplier and gateway secrets stay server-side
 * (Technical Specification section 11.1 - never NEXT_PUBLIC_*).
 *
 * NOTE: supplier enable/disable, routing weights (50/50, 60/40, 70/30) and
 * thresholds are NOT environment variables - they are live configuration
 * stored in the RoutingConfig table and managed from Super Admin > Routing.
 *
 * DataMart variables (matching Project Settings > Environment Variables):
 *  - DATAMART_PUBLIC_API_BASE_URL / DATAMART_PUBLIC_STORE_SLUG
 *      The two public pull endpoints used to fetch the live catalogue, the
 *      MashUp feed and the purchase handoff of the existing customer store.
 *  - DATAMART_API_BASE_URL / DATAMART_API_BASE_URL2
 *      Store API bases (Bearer) for authenticated store views.
 *  - Developer API keys - the SIMPLE and FULL store keys ARE the same
 *      developer API (api.datamartgh.shop/api/developer, X-API-Key auth).
 *      Every configured key joins a rotation pool, so requests are spread
 *      across keys and the aggregate rate limit scales with each extra key:
 *        DATAMART_FULL_API_KEY, DATAMART_SIMPLE_API_KEY,
 *        DATAMART_SIMPLE_API_KEY2, DATAMART_DEVELOPER_API_KEY (alias).
 *  - DATAMART_DEVELOPER_API_SECRET
 *      Optional X-API-Secret when the second-secret rule is enabled on a key.
 *  - DATAMART_WITHDRAWAL_SIGNING_SECRET
 *      HMAC signing secret for POST /v1/withdrawals (withdrawal API docs).
 */
function str(name: string, fallback = ""): string {
  return process.env[name] || fallback;
}

export const env = {
  authSecret: str("AUTH_SECRET", "dev-only-secret-do-not-use-in-production"),
  /** Trailing slashes stripped - a "https://host/" APP_BASE_URL must never
   *  produce double-slash callback/webhook URLs (real DataMart portal bug). */
  baseUrl: str("APP_BASE_URL", "http://localhost:3000").replace(/\/+$/, ""),

  /** Private store API (Bearer) - reserved for FULL-store suppliers. */
  datamartBaseUrl: str("DATAMART_API_BASE_URL", ""),
  datamartBaseUrl2: str("DATAMART_API_BASE_URL2", ""),

  /** Public agent-store pull API (catalogue, mashup feed, purchase handoff). */
  datamartPublicBaseUrl: str(
    "DATAMART_PUBLIC_API_BASE_URL",
    str("DATAMART_API_BASE_URL", "https://api.datamartgh.shop/api/v1")
  ),
  datamartStoreSlug: str("DATAMART_PUBLIC_STORE_SLUG", "brivian-ltd"),

  cronSecret: str("CRON_SECRET", ""),
};

/**
 * Developer API key pool (rotation). Every key hits the same documented
 * developer API, so using the SIMPLE and FULL keys together doubles (or
 * more) the aggregate request budget before any single key's rate limit
 * (200 req/min general, 150 purchases) is felt.
 */
export function developerKeyPool(): string[] {
  const keys = [
    process.env.DATAMART_DEVELOPER_API_KEY,
    process.env.DATAMART_FULL_API_KEY,
    process.env.DATAMART_SIMPLE_API_KEY,
    process.env.DATAMART_SIMPLE_API_KEY2,
    process.env.DATAMART_API_KEY,
  ]
    .map((k) => (k ?? "").trim())
    .filter((k) => k.length > 0);
  return [...new Set(keys)];
}

/** Resolve a secret by the env-var NAME stored on a supplier record. */
export function secretByRef(ref: string | null | undefined): string {
  if (!ref) return "";
  return process.env[ref] ?? "";
}
