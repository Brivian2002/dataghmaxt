import { PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

/**
 * Some hosts (Railway/Aiven-style panels) provide a DATABASE_URL without an
 * sslmode parameter and a separate DATABASE_SSL flag instead. When set and the
 * URL has no sslmode of its own, append it; otherwise leave the URL untouched.
 * Returns undefined when nothing needs overriding (Prisma then reads
 * DATABASE_URL from the schema, including the local SQLite setup).
 */
function sslAdjustedDatasourceUrl(): string | undefined {
  const url = process.env.DATABASE_URL;
  const ssl = process.env.DATABASE_SSL?.trim().toLowerCase();
  if (!url || !ssl || url.includes("sslmode=")) return undefined;
  const sep = url.includes("?") ? "&" : "?";
  if (["false", "0", "no", "disable"].includes(ssl)) return `${url}${sep}sslmode=disable`;
  return `${url}${sep}sslmode=require`; // true / require / prefer
}

const sslUrl = sslAdjustedDatasourceUrl();

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
    ...(sslUrl ? { datasources: { db: { url: sslUrl } } } : {}),
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = db;
