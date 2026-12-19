/**
 * DataGHmart bootstrap - production initialization. NOT demo data.
 * Runs automatically before every build (package.json prebuild) and manually
 * via: npm run db:bootstrap
 *
 * Creates ONLY what a real deployment needs to operate, in dependency order:
 *   1. The DataMart SIMPLE store registry row (credential reference only)
 *   2. Routing defaults only when no routing config exists
 *   3. The Super Admin account (ADMIN_EMAIL / ADMIN_PASSWORD) - skipped with a
 *      warning when the environment does not provide it, so a build never
 *      fails merely because the owner has not set the login yet
 *
 * Everything else starts EMPTY by design: products arrive via live catalogue
 * sync (build step + Admin > Suppliers > Sync), wallet balances via live
 * wallet sync, orders via real customer purchases. Safe to re-run (upserts).
 */
import prismaClient from "@prisma/client";
import { randomBytes, scryptSync } from "node:crypto";
import { resolveDatabaseUrl } from "./db-url.mjs";

const { PrismaClient } = prismaClient;

// Accept an explicit DATABASE_URL or the Vercel Prisma Postgres integration
// variables (DATABASE_URL_POOLED / POSTGRES_URL / PRISMA_DATABASE_URL).
// A file: URL (local SQLite dev workflow) passes through unchanged.
const rawDbUrl = (process.env.DATABASE_URL ?? "").trim();
let sqliteLocal = false;
try {
  sqliteLocal = rawDbUrl.startsWith("file:");
} catch {
  sqliteLocal = false;
}
const resolvedUrl = resolveDatabaseUrl();
if (!resolvedUrl && !sqliteLocal) {
  // Soft failure: a missing/unreachable connection string must never block a
  // deployment. Bootstrap already ran in earlier builds (idempotent upserts);
  // a later redeploy with a healthy DATABASE_URL finishes any pending step.
  console.warn("[bootstrap] WARN: no usable PostgreSQL connection string; bootstrap skipped for this build.");
  process.exit(0);
}
if (resolvedUrl) {
  process.env.DATABASE_URL = resolvedUrl.url;
}

// Hard deadline: a hung database connection must never stall a deployment
// build indefinitely. Bootstrap is idempotent (upserts) and its work
// persists across builds, so a deadline hit logs a warning and exits 0 -
// the deployment continues and a later build/redeploy finishes the rest.
const BOOTSTRAP_DEADLINE_MS = Number(process.env.BOOTSTRAP_DEADLINE_MS ?? 120_000);
const deadline = setTimeout(() => {
  console.warn(
    `[bootstrap] WARN: exceeded the ${BOOTSTRAP_DEADLINE_MS / 1000}s deadline - continuing the deployment. ` +
      "Bootstrap already ran in earlier builds; re-run it via Admin tools or redeploy to finish any pending step."
  );
  process.exit(0);
}, BOOTSTRAP_DEADLINE_MS);
deadline.unref?.();

const db = new PrismaClient();

function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  return `scrypt:${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

function boolEnv(name, fallback) {
  const v = (process.env[name] ?? "").toLowerCase();
  if (v === "true" || v === "1") return true;
  if (v === "false" || v === "0") return false;
  return fallback;
}

async function main() {
  console.log("Bootstrapping DataGHmart (real configuration only)...");

  // 1. DataMart store registry - credential REFERENCES only (never raw keys).
  //    SUPPLIER_MODE is an alias: "simple" (default), "dual"/"both", "full".
  const mode = (process.env.SUPPLIER_MODE ?? "").trim().toLowerCase();
  const simpleDefault = mode === "full" ? false : true;
  const fullWanted = boolEnv("SUPPLIER_FULL_ENABLED", mode === "dual" || mode === "both");
  const simple = await db.supplier.upsert({
    where: { internalCode: "datamart_simple" },
    // Existing supplier settings are operational configuration; deployments
    // must never reset them from build-time environment defaults.
    update: {},
    create: {
      internalCode: "datamart_simple",
      displayName: "DataGHmart",
      storeType: "SIMPLE",
      enabled: boolEnv("SUPPLIER_SIMPLE_ENABLED", simpleDefault),
      apiKeyRef: "DATAMART_SIMPLE_API_KEY",
      webhookSecretRef: "DATAMART_SIMPLE_WEBHOOK_SECRET",
      weight: 100,
      priority: 0,
      meta: JSON.stringify({ checkoutProvider: "current_store", publicApiBase: "https://api.datamartgh.shop/api/v1", storeSlug: "brivian-ltd" }),
    },
  });
  const fullSupplier = await db.supplier.findUnique({ where: { internalCode: "datamart_full" }, select: { enabled: true, weight: true } });
  console.log(`  SIMPLE store preserved/configured (enabled=${simple.enabled}, weight=${simple.weight}${resolvedUrl ? `; DB source: ${resolvedUrl.source}` : "; local SQLite"}).`);
  if (fullWanted) {
    console.log(`  FULL supplier settings preserved${fullSupplier ? ` (enabled=${fullSupplier.enabled}, weight=${fullSupplier.weight})` : " (not configured)"}; build does not change supplier state.`);
  } else {
    console.log(`  FULL supplier settings preserved${fullSupplier ? ` (enabled=${fullSupplier.enabled}, weight=${fullSupplier.weight})` : " (not configured)"}.`);
  }

  // 2. Routing defaults: SIMPLE only until the owner explicitly changes it in
  //    Super Admin > Routing. An existing configuration is PRESERVED so admin
  //    changes (50/50, 60/40, 70/30...) survive redeploys.
  const existingConfig = await db.routingConfig.findFirst({ orderBy: { updatedAt: "desc" } });
  if (!existingConfig) {
    await db.routingConfig.create({
      data: { mode: "simple_first", simpleWeight: 100, fullWeight: 0, fallbackEnabled: false, minMarginMinor: 100 },
    });
    console.log("  Routing config created: SIMPLE only (100%), FULL 0%, fallback disabled.");
  } else {
    console.log(`  Routing config preserved from database (${existingConfig.mode}, ${existingConfig.simpleWeight}/${existingConfig.fullWeight}).`);
  }

  // 3. Super Admin - promote the configured existing account only by the owner's
  //    authorization. Missing configuration is a warning, not a build failure.
  let adminId = null;
  const email = (process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? "";
  if (!email) {
    console.warn("  WARNING: ADMIN_EMAIL is not set - Super Admin login not provisioned yet.");
  } else {
    const existingAdmin = await db.user.findUnique({ where: { email } });
    if (!existingAdmin && (!password || password.length < 8)) {
      console.warn("  WARNING: ADMIN_EMAIL is set but ADMIN_PASSWORD is missing/short (min 8 chars) - Super Admin account not created yet.");
    } else {
      const admin = await db.user.upsert({
        where: { email },
        update: { role: "super_admin" }, // authorized role promotion only; preserve existing password
        create: { email, passwordHash: hashPassword(password), role: "super_admin" },
      });
      if (admin.role !== "super_admin") {
        console.warn("  WARNING: configured account role could not be set to Super Admin.");
      } else {
        adminId = admin.id;
        console.log("  Super Admin account initialized.");
      }
    }
  }

  await db.auditLog.create({
    data: {
      actorId: adminId,
      action: "system.bootstrap",
      entityType: "platform",
      oldValue: null,
      newValue: "Existing supplier and routing settings preserved; missing defaults created; Super Admin provisioned=" + (adminId ? "yes" : "no"),
    },
  });

  console.log("");
  console.log("Bootstrap complete. Existing supplier/routing configuration preserved; no order or payment records changed.");
  if (!adminId) {
    console.log("  Set ADMIN_EMAIL (+ ADMIN_PASSWORD for a brand-new account) and redeploy to provision the Super Admin login.");
  }
  console.log("  Sign in at /login to review supplier settings and synchronize the product catalogue as needed.");
}

main()
  .catch((e) => {
    // Soft failure, consistent with deploy-sync.mjs / sync-simple.mjs: a
    // transient database outage must never fail the production deploy. Schema
    // and config persist across builds, so a redeploy completes pending steps.
    console.error("[bootstrap] WARN: bootstrap skipped this build -", e instanceof Error ? e.message : e);
    console.error("[bootstrap] The deployment continues; redeploy (or run Admin tools) once the database connection is healthy.");
  })
  .finally(() => {
    clearTimeout(deadline);
    return db.$disconnect();
  });
