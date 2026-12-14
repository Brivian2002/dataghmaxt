import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/**
 * Preserve a host-provided sslmode, honor DATABASE_SSL when it is needed, and
 * disable prepared statements for Supabase's transaction-mode pooler. The
 * latter avoids duplicate prepared-statement errors across pooled connections.
 * Returns undefined when no override is needed.
 */
function adjustedDatasourceUrl(): string | undefined {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) return undefined;

  let url: URL;
  try {
    url = new URL(rawUrl);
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

const datasourceUrl = adjustedDatasourceUrl();

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
    ...(datasourceUrl ? { datasources: { db: { url: datasourceUrl } } } : {}),
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
