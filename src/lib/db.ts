import { spawnSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

const PLAIN_POSTGRES = ["postgres:", "postgresql:"];

/**
 * Normalize a candidate URL: validate the protocol and apply
 * provider-specific Prisma flags. Supabase and Neon transaction-pooler
 * endpoints get pgbouncer=true (avoids prepared-statement collisions,
 * PostgreSQL error 42P05, across pooled sessions); Neon additionally
 * requires TLS.
 */
function normalizePostgresUrl(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (!PLAIN_POSTGRES.includes(url.protocol)) return null;
  const host = url.hostname.toLowerCase();
  const supabasePooled = host.endsWith(".pooler.supabase.com");
  const neonPooled = host.endsWith(".neon.tech") && host.includes("-pooler.");
  if ((supabasePooled || neonPooled) && !url.searchParams.has("pgbouncer")) {
    url.searchParams.set("pgbouncer", "true");
  }
  if (neonPooled && !url.searchParams.has("sslmode")) {
    url.searchParams.set("sslmode", "require");
  }
  return url;
}

/** Preserve a host-provided sslmode and honor DATABASE_SSL when it is needed. */
function withSslMode(url: URL): string {
  const ssl = process.env.DATABASE_SSL?.trim().toLowerCase();
  if (ssl && !url.searchParams.has("sslmode")) {
    url.searchParams.set(
      "sslmode",
      ["false", "0", "no", "disable"].includes(ssl) ? "disable" : "require",
    );
  }
  return url.toString();
}

/**
 * TCP reachability probe: the host must resolve AND something must accept the
 * connection. Used only for DATABASE_URL -> DATABASE_URL2 failover - a paused
 * or deleted primary database must never take the whole platform down when a
 * secondary URL is configured. A refused connect / timeout is the reliable
 * failure signal for paused Supabase projects; a full query probe is not
 * possible synchronously here. Probe-infrastructure errors (e.g. node cannot
 * spawn) count as REACHABLE so a broken probe can never silently migrate the
 * platform onto the wrong database.
 */
function tcpReachable(url: URL): boolean {
  try {
    const port = Number(url.port) || 5432;
    const script =
      `const net=require("net");` +
      `const s=net.connect({host:${JSON.stringify(url.hostname)},port:${port},timeout:4000},()=>{process.exit(0)});` +
      `s.on("timeout",()=>{s.destroy();process.exit(1)});` +
      `s.on("error",()=>process.exit(1));`;
    const r = spawnSync(process.execPath, ["-e", script], { timeout: 6000, stdio: "ignore" });
    if (r.error) return true; // probe itself unavailable - keep the primary
    return r.status === 0;
  } catch {
    return true;
  }
}

/**
 * Resolve the PostgreSQL connection string for this server instance.
 *
 * Order: DATABASE_URL (owner's primary, currently Supabase), DATABASE_URL2
 * (optional Neon failover - promoted automatically when the primary is unset,
 * invalid or unreachable), then the variables the Vercel Prisma Postgres
 * integration injects: DATABASE_URL_POOLED (pooled.db.prisma.io, application
 * traffic), POSTGRES_URL and PRISMA_DATABASE_URL. Returns { url, source } or
 * null.
 */
function resolveDatabaseUrl(): { url: string; source: string } | null {
  const primary = (process.env.DATABASE_URL ?? "").trim();
  const secondary = (process.env.DATABASE_URL2 ?? "").trim();

  // Explicit failover pair: probe the primary once per server instance and
  // promote the secondary when it cannot be reached.
  if (primary && secondary) {
    const p = normalizePostgresUrl(primary);
    const s = normalizePostgresUrl(secondary);
    if (p && s) {
      if (tcpReachable(p)) return { url: withSslMode(p), source: "DATABASE_URL" };
      console.warn("[db] DATABASE_URL is unreachable - failing over to DATABASE_URL2 (secondary).");
      return { url: withSslMode(s), source: "DATABASE_URL2 (failover)" };
    }
  }

  const order = ["DATABASE_URL", "DATABASE_URL2", "DATABASE_URL_POOLED", "POSTGRES_URL", "PRISMA_DATABASE_URL"];
  for (const name of order) {
    const raw = (process.env[name] ?? "").trim();
    if (!raw) continue;
    const url = normalizePostgresUrl(raw);
    if (url) return { url: withSslMode(url), source: name };
  }
  return null;
}

const resolvedDb = resolveDatabaseUrl();

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
    ...(resolvedDb ? { datasources: { db: { url: resolvedDb.url } } } : {}),
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
