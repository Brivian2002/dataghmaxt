/**
 * Environment access. All supplier and gateway secrets stay server-side
 * (Technical Specification section 11.1 - never NEXT_PUBLIC_*).
 *
 * NOTE: supplier enable/disable, routing weights (50/50, 60/40, 70/30) and
 * thresholds are NOT environment variables - they are live configuration
 * stored in the RoutingConfig table and managed from Super Admin > Routing.
 */
function str(name: string, fallback = ""): string {
  return process.env[name] || fallback;
}

export const env = {
  authSecret: str("AUTH_SECRET", "dev-only-secret-do-not-use-in-production"),
  baseUrl: str("APP_BASE_URL", "http://localhost:3000"),

  datamartBaseUrl: str("DATAMART_API_BASE_URL", ""),

  cronSecret: str("CRON_SECRET", ""),
};

/** Resolve a secret by the env-var NAME stored on a supplier record. */
export function secretByRef(ref: string | null | undefined): string {
  if (!ref) return "";
  return process.env[ref] ?? "";
}
