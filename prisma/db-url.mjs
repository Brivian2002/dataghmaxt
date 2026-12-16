/**
 * Shared database URL resolution for build/deploy scripts
 * (deploy-sync.mjs, bootstrap.mjs, sync-simple.mjs).
 *
 * Resolution order honours an explicitly-set DATABASE_URL first (owner's
 * primary, currently Supabase), then DATABASE_URL2 (optional Neon failover -
 * promoted automatically when the primary is unset, invalid or unreachable),
 * then falls back to the variables the Vercel Prisma Postgres integration
 * injects:
 *   - DATABASE_URL_POOLED (pooled.db.prisma.io - application traffic)
 *   - POSTGRES_URL        (direct db.prisma.io - migrations)
 *   - PRISMA_DATABASE_URL (legacy alias)
 * All of them are plain postgres:// URLs, so the standard Prisma Client
 * works without driver adapters.
 *
 * Supabase transaction-pooler hosts (*.pooler.supabase.com) and Neon
 * transaction-pooler hosts (*-pooler.*.neon.tech) automatically get Prisma's
 * pgbouncer=true flag to avoid prepared-statement collisions (PostgreSQL
 * error 42P05) between pooled sessions; Neon additionally gets sslmode=require.
 *
 * Failover probe: when BOTH DATABASE_URL and DATABASE_URL2 are valid
 * postgres:// URLs, a ~4s TCP connect probe decides which one is used, so a
 * paused/dead primary can never block a deployment while a healthy secondary
 * exists. Probe-infrastructure errors keep the primary (fail-safe).
 */

import { spawnSync } from "node:child_process";

const PLAIN_POSTGRES = ["postgres:", "postgresql:"];

/** Validate + normalize a candidate URL (provider flags). null when unusable. */
function normalizePostgresUrl(raw) {
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (!PLAIN_POSTGRES.includes(parsed.protocol)) return null;
  const host = parsed.hostname.toLowerCase();
  const supabasePooled = host.endsWith(".pooler.supabase.com");
  const neonPooled = host.endsWith(".neon.tech") && host.includes("-pooler.");
  if ((supabasePooled || neonPooled) && !parsed.searchParams.has("pgbouncer")) {
    parsed.searchParams.set("pgbouncer", "true");
  }
  if (neonPooled && !parsed.searchParams.has("sslmode")) {
    parsed.searchParams.set("sslmode", "require");
  }
  return parsed;
}

/** TCP connect probe; probe errors are treated as reachable (keep primary). */
function tcpReachable(parsed) {
  try {
    const port = Number(parsed.port) || 5432;
    const script =
      `const net=require("net");` +
      `const s=net.connect({host:${JSON.stringify(parsed.hostname)},port:${port},timeout:4000},()=>{process.exit(0)});` +
      `s.on("timeout",()=>{s.destroy();process.exit(1)});` +
      `s.on("error",()=>process.exit(1));`;
    const r = spawnSync(process.execPath, ["-e", script], { timeout: 6000, stdio: "ignore" });
    if (r.error) return true;
    return r.status === 0;
  } catch {
    return true;
  }
}

export function resolveDatabaseUrl({ preferPooled = false } = {}) {
  const primaryRaw = (process.env.DATABASE_URL ?? "").trim();
  const secondaryRaw = (process.env.DATABASE_URL2 ?? "").trim();

  // Explicit failover pair: probe the primary, promote the secondary on failure.
  if (primaryRaw && secondaryRaw) {
    const p = normalizePostgresUrl(primaryRaw);
    const s = normalizePostgresUrl(secondaryRaw);
    if (p && s) {
      if (tcpReachable(p)) return { url: p.toString(), source: "DATABASE_URL" };
      console.error("[db-url] DATABASE_URL is unreachable - failing over to DATABASE_URL2 (secondary).");
      return { url: s.toString(), source: "DATABASE_URL2 (failover)" };
    }
  }

  const order = preferPooled
    ? ["DATABASE_URL", "DATABASE_URL2", "DATABASE_URL_POOLED", "POSTGRES_URL", "PRISMA_DATABASE_URL"]
    : ["DATABASE_URL", "DATABASE_URL2", "POSTGRES_URL", "DATABASE_URL_POOLED", "PRISMA_DATABASE_URL"];

  let accelerateOnly = null;
  for (const name of order) {
    const raw = (process.env[name] ?? "").trim();
    if (!raw) continue;

    const parsed = normalizePostgresUrl(raw);
    if (!parsed) {
      // prisma+postgres:// (Accelerate protocol) is not usable by the
      // standard Prisma Client build this project ships with.
      try {
        if (new URL(raw).protocol === "prisma+postgres:") accelerateOnly = name;
      } catch {
        // not a URL at all - skip
      }
      continue;
    }
    return { url: parsed.toString(), source: name };
  }

  if (accelerateOnly) {
    console.error(
      `[db-url] Only ${accelerateOnly}=prisma+postgres:// is set. This build needs a plain postgres:// URL ` +
        "(e.g. POSTGRES_URL or DATABASE_URL from the Vercel Prisma Postgres integration, or your Supabase/Neon URL)."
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
 * a dedicated session).
 *
 * Neon's pooled endpoint (…-pooler.<region>.neon.tech) is likewise
 * transaction-mode; the DDL-safe form is the DIRECT endpoint (the same host
 * without the "-pooler" segment), which also needs TLS. Everything else
 * passes through unchanged.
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
  if (host.endsWith(".neon.tech") && host.includes("-pooler.")) {
    parsed.hostname = host.replace("-pooler.", ".");
    parsed.searchParams.delete("pgbouncer");
    if (!parsed.searchParams.has("sslmode")) {
      parsed.searchParams.set("sslmode", "require");
    }
    return { url: parsed.toString(), source: `${resolved.source} rewritten to Neon direct endpoint (DDL-safe)` };
  }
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
