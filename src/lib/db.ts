import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/**
 * Resolve the PostgreSQL connection string. An explicitly-set DATABASE_URL
 * (owner's Supabase/Neon URL) wins; otherwise fall back to the variables the
 * Vercel Prisma Postgres integration injects - DATABASE_URL_POOLED
 * (pooled.db.prisma.io, application traffic), POSTGRES_URL and
 * PRISMA_DATABASE_URL. Returns { url, source } or null.
 */
function resolveDatabaseUrl(): { url: string; source: string } | null {
  const order = ["DATABASE_URL", "DATABASE_URL_POOLED", "POSTGRES_URL", "PRISMA_DATABASE_URL"];
  for (const name of order) {
    const raw = (process.env[name] ?? "").trim();
    if (!raw) continue;
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      continue;
    }
    if (!["postgres:", "postgresql:"].includes(url.protocol)) continue;

    if (url.hostname.toLowerCase().endsWith(".pooler.supabase.com") && !url.searchParams.has("pgbouncer")) {
      url.searchParams.set("pgbouncer", "true");
    }
    return { url: url.toString(), source: name };
  }
  return null;
}

/**
 * Preserve a host-provided sslmode, honor DATABASE_SSL when it is needed, and
 * disable prepared statements for Supabase's transaction-mode pooler. The
 * latter avoids duplicate prepared-statement errors across pooled connections.
 * Returns undefined when no override is needed.
 */
function adjustedDatasourceUrl(resolved: { url: string; source: string }): string | undefined {
  let url: URL;
  try {
    url = new URL(resolved.url);
  } catch {
    return undefined;
  }

  let changed = false;
  const ssl = process.env.DATABASE_SSL?.trim().toLowerCase();
  if (ssl && !url.searchParams.has("sslmode")) {
    url.searchParams.set(
      "sslmode",
      ["false", "0", "no", "disable"].includes(ssl) ? "disable" : "require",
    );
    changed = true;
  }

  if (
    url.hostname.toLowerCase().endsWith(".pooler.supabase.com") &&
    !url.searchParams.has("pgbouncer")
  ) {
    url.searchParams.set("pgbouncer", "true");
    changed = true;
  }

  return changed ? url.toString() : undefined;
}

const resolvedDb = resolveDatabaseUrl();
const datasourceUrl = resolvedDb ? adjustedDatasourceUrl(resolvedDb) : undefined;

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
    ...(datasourceUrl ? { datasources: { db: { url: datasourceUrl } } } : {}),
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
