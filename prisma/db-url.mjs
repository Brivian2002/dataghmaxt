/**
 * Shared database URL resolution for build/deploy scripts
 * (deploy-sync.mjs, bootstrap.mjs, sync-simple.mjs).
 *
 * Resolution order honours an explicitly-set DATABASE_URL first (owner's
 * Supabase/Neon URL wins), then falls back to the variables the Vercel
 * Prisma Postgres integration injects:
 *   - DATABASE_URL_POOLED (pooled.db.prisma.io - application traffic)
 *   - POSTGRES_URL        (direct db.prisma.io - migrations)
 *   - PRISMA_DATABASE_URL (legacy alias)
 * All of them are plain postgres:// URLs, so the standard Prisma Client
 * works without driver adapters.
 *
 * Supabase transaction-pooler hosts (*.pooler.supabase.com) automatically
 * get Prisma's pgbouncer=true flag to avoid prepared-statement collisions
 * (PostgreSQL error 42P05) between pooled sessions.
 */

const PLAIN_POSTGRES = ["postgres:", "postgresql:"];

export function resolveDatabaseUrl({ preferPooled = false } = {}) {
  const order = preferPooled
    ? ["DATABASE_URL", "DATABASE_URL_POOLED", "POSTGRES_URL", "PRISMA_DATABASE_URL"]
    : ["DATABASE_URL", "POSTGRES_URL", "DATABASE_URL_POOLED", "PRISMA_DATABASE_URL"];

  let accelerateOnly = null;
  for (const name of order) {
    const raw = (process.env[name] ?? "").trim();
    if (!raw) continue;

    let parsed;
    try {
      parsed = new URL(raw);
    } catch {
      continue;
    }

    if (!PLAIN_POSTGRES.includes(parsed.protocol)) {
      // prisma+postgres:// (Accelerate protocol) is not usable by the
      // standard Prisma Client build this project ships with.
      if (parsed.protocol === "prisma+postgres:") accelerateOnly = name;
      continue;
    }

    if (parsed.hostname.toLowerCase().endsWith(".pooler.supabase.com") && !parsed.searchParams.has("pgbouncer")) {
      parsed.searchParams.set("pgbouncer", "true");
    }
    return { url: parsed.toString(), source: name };
  }

  if (accelerateOnly) {
    console.error(
      `[db-url] Only ${accelerateOnly}=prisma+postgres:// is set. This build needs a plain postgres:// URL ` +
        "(e.g. POSTGRES_URL or DATABASE_URL from the Vercel Prisma Postgres integration, or your Supabase URL)."
    );
  }
  return null;
}

/**
 * DDL-safe connection URL for schema operations (prisma db push).
 *
 * `prisma db push` needs a STABLE database session: the schema engine takes a
 * session-level advisory lock while it alters tables. Supabase's transaction
 * pooler (port 6543) hands every statement to a random backend session, so
 * the advisory lock ends up on one server connection while the rest of the
 * schema work runs on others - the push waits forever and the Vercel build
 * hangs (and a canceled build can leave a stale lock that hangs the next one
 * too). This is exactly why Prisma's own docs require a direct or
 * session-mode connection for migrations and schema pushes.
 *
 * Supabase's SESSION pooler listens on port 5432 of the same
 * *.pooler.supabase.com host and behaves like a dedicated connection, so it
 * is safe for DDL and works over IPv4 (the direct db.<ref>.supabase.co host
 * is IPv6-only on free projects). This helper rewrites :6543 to :5432 for
 * those hosts and drops the pgbouncer flag (prepared statements are fine on
 * a dedicated session). Everything else passes through unchanged.
 */
export function resolveDdlUrl() {
  const resolved = resolveDatabaseUrl();
  if (!resolved) return null;

  let parsed;
  try {
    parsed = new URL(resolved.url);
  } catch {
    return resolved;
  }

  const host = parsed.hostname.toLowerCase();
  if (host.endsWith(".pooler.supabase.com")) {
    if (parsed.port === "6543") {
      parsed.port = "5432";
      parsed.searchParams.delete("pgbouncer");
      if (!parsed.searchParams.has("connect_timeout")) {
        parsed.searchParams.set("connect_timeout", "15");
      }
      return { url: parsed.toString(), source: `${resolved.source} rewritten to session pooler :5432 (DDL-safe)` };
    }
    // Already a session/direct-style pooler URL; the pgbouncer flag is
    // unnecessary for DDL but harmless - leave it untouched.
  }
  return resolved;
}
