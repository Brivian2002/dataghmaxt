/**
 * Deployment-time database schema sync.
 *
 * Runs `prisma db push` whenever a PostgreSQL connection string is present in
 * the build environment (DATABASE_URL, or the Vercel Prisma Postgres
 * integration's POSTGRES_URL / DATABASE_URL_POOLED). This keeps the live
 * database in lock-step with prisma/schema.prisma on every deployment.
 * Without it, schema changes (e.g. Reseller.username) never reach production
 * and queries fail with P2022 "column does not exist".
 *
 * Local sandbox development (SQLite workflow, file: DATABASE_URL) skips this
 * step; run `npm run db:push:sqlite` there instead.
 *
 * Schema sync is deliberately non-destructive: never accept a schema diff that
 * Prisma identifies as requiring data loss. If schema sync fails, fail this
 * deployment rather than serving code that expects columns absent in the DB.
 */
import { execSync } from "node:child_process";
import { resolveDdlUrl } from "./db-url.mjs";

const raw = process.env.DATABASE_URL ?? "";

if (raw) {
  try {
    const parsed = new URL(raw);
    if (!["postgres:", "postgresql:"].includes(parsed.protocol)) {
      console.log(`[deploy-sync] Non-PostgreSQL datasource (${parsed.protocol}) - skipping schema sync (local dev).`);
      process.exit(0);
    }
  } catch {
    console.log("[deploy-sync] DATABASE_URL is not a valid URL - skipping schema sync.");
    process.exit(0);
  }
}

// Schema pushes MUST use a DDL-safe connection (session pooler :5432 or a
// direct connection). Running prisma db push through Supabase's transaction
// pooler (:6543) hangs the build - see prisma/db-url.mjs resolveDdlUrl().
const resolved = resolveDdlUrl();
if (!resolved) {
  console.log("[deploy-sync] No PostgreSQL connection string found - skipping schema sync (local dev).");
  process.exit(0);
}
process.env.DATABASE_URL = resolved.url;
console.log(`[deploy-sync] Using database connection from ${resolved.source}.`);

// Hard ceiling so a stuck push can never eat the whole build minutes again.
// Successful pushes complete in seconds (previous builds: well under 1 min).
const PUSH_TIMEOUT_MS = Number(process.env.SCHEMA_PUSH_TIMEOUT_MS ?? 90_000);

function push(attempt) {
  console.log(`[deploy-sync] Syncing database schema (prisma db push, attempt ${attempt})...`);
  try {
    execSync("npx prisma db push --skip-generate", {
      stdio: "inherit",
      env: process.env,
      timeout: PUSH_TIMEOUT_MS,
      killSignal: "SIGKILL",
    });
  } catch (error) {
    if (error && error.killed === true) {
      throw new Error(`prisma db push exceeded the ${PUSH_TIMEOUT_MS / 1000}s deadline (stale schema lock or unreachable DDL connection)`);
    }
    throw error;
  }
}

let succeeded = false;
for (const attempt of [1, 2]) {
  try {
    push(attempt);
    succeeded = true;
    console.log("[deploy-sync] Database schema is up to date.");
    break;
  } catch (error) {
    console.error(
      `[deploy-sync] Schema sync attempt ${attempt} failed: ${error instanceof Error ? error.message : error}`
    );
    if (attempt === 1) console.error("[deploy-sync] Retrying once...");
  }
}

if (!succeeded) {
  // Fail closed: a green deployment with a stale schema can break live routes.
  console.error("[deploy-sync] ERROR: database schema could not be synced after retries.");
  console.error("[deploy-sync] Aborting deployment to protect data and prevent application/schema mismatch.");
  process.exit(1);
}
