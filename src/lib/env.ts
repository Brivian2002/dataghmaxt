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
 *      Any component that talks to the agent-store feed MUST read these
 *      instead of hardcoding the URL or slug.
 *  - DATAMART_DEVELOPER_API_KEY / DATAMART_DEVELOPER_API_SECRET
 *      Optional developer-API credentials used for MTN MashUp purchases,
 *      order status, transactions, withdrawals and result checkers.
 *      Server-side only - never exposed to the browser.
 */
function str(name: string, fallback = ""): string {
  return process.env[name] || fallback;
}

export const env = {
  authSecret: str("AUTH_SECRET", "dev-only-secret-do-not-use-in-production"),
  baseUrl: str("APP_BASE_URL", "http://localhost:3000"),

  /** Private store API (Bearer) - reserved for FULL-store suppliers. */
  datamartBaseUrl: str("DATAMART_API_BASE_URL", ""),

  /** Public agent-store pull API (catalogue, mashup feed, purchase handoff). */
  datamartPublicBaseUrl: str(
    "DATAMART_PUBLIC_API_BASE_URL",
    str("DATAMART_API_BASE_URL", "https://api.datamartgh.shop/api/v1")
  ),
  datamartStoreSlug: str("DATAMART_PUBLIC_STORE_SLUG", "brivian-ltd"),

  cronSecret: str("CRON_SECRET", ""),
};

/** Resolve a secret by the env-var NAME stored on a supplier record. */
export function secretByRef(ref: string | null | undefined): string {
  if (!ref) return "";
  return process.env[ref] ?? "";
}
