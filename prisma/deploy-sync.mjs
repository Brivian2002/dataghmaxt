/**
 * Deployment-time database schema sync.
 *
 * Runs `prisma db push` whenever a PostgreSQL DATABASE_URL is present in the
 * build environment (Vercel injects env vars during builds). This keeps the
 * live database in lock-step with prisma/schema.prisma on every deployment.
 * Without it, schema changes (e.g. Reseller.username) never reach production
 * and queries fail with P2022 "column does not exist".
 *
 * Local sandbox development (SQLite workflow, no DATABASE_URL) skips this step;
 * run `npm run db:push:sqlite` there instead.
 *
 * Supabase transaction-pooler hosts (*.pooler.supabase.com) need Prisma's
 * `pgbouncer=true` flag so the DDL connection does not collide with pooled
 * prepared statements (PostgreSQL error 42P05).
 *
 * Exit behaviour: one retry, then a hard failure. A deployment whose schema
 * cannot be synced must not silently serve queries against stale tables.
 * Destructive changes still require explicit --accept-data-loss and therefore
 * fail the build instead of silently dropping data.
 */
import { execSync } from "node:child_process";

const raw = process.env.DATABASE_URL ?? "";

if (!raw) {
  console.log("[deploy-sync] DATABASE_URL not set - skipping schema sync (local dev).");
  process.exit(0);
}

let parsed;
try {
  parsed = new URL(raw);
} catch {
  console.log("[deploy-sync] DATABASE_URL is not a valid URL - skipping schema sync.");
  process.exit(0);
}

if (!["postgres:", "postgresql:"].includes(parsed.protocol)) {
  console.log(`[deploy-sync] Non-PostgreSQL datasource (${parsed.protocol}) - skipping schema sync.`);
  process.exit(0);
}

if (parsed.hostname.toLowerCase().endsWith(".pooler.supabase.com") && !parsed.searchParams.has("pgbouncer")) {
  parsed.searchParams.set("pgbouncer", "true");
  process.env.DATABASE_URL = parsed.toString();
  console.log("[deploy-sync] Supabase transaction pooler detected - added pgbouncer=true.");
}

function push(attempt) {
  console.log(`[deploy-sync] Syncing database schema (prisma db push, attempt ${attempt})...`);
  execSync("npx prisma db push --skip-generate", { stdio: "inherit", env: process.env });
}

try {
  push(1);
  console.log("[deploy-sync] Database schema is up to date.");
} catch {
  console.error("[deploy-sync] Schema sync failed - retrying once...");
  try {
    push(2);
    console.log("[deploy-sync] Database schema is up to date (retry succeeded).");
  } catch (secondError) {
    console.error("[deploy-sync] ERROR: database schema could not be synced. Deployment stopped.");
    console.error(secondError instanceof Error ? secondError.message : secondError);
    process.exit(1);
  }
}
