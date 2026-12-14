/**
 * DataGHmart bootstrap - production initialization. NOT demo data.
 * Runs automatically before every build (package.json prebuild) and manually
 * via: npm run db:bootstrap
 *
 * Creates ONLY what a real deployment needs to operate, in dependency order:
 *   1. The DataMart SIMPLE store registry row (credential reference only)
 *   2. SIMPLE-only routing; any existing FULL supplier stays disabled
 *   3. The Super Admin account (ADMIN_EMAIL / ADMIN_PASSWORD) - skipped with a
 *      warning when the environment does not provide it, so a build never
 *      fails merely because the owner has not set the login yet
 *
 * Everything else starts EMPTY by design: products arrive via live catalogue
 * sync (build step + Admin > Suppliers > Sync), wallet balances via live
 * wallet sync, orders via real customer purchases. Safe to re-run (upserts).
 */
import { PrismaClient } from "@prisma/client";
import { randomBytes, scryptSync } from "node:crypto";

// Supabase transaction-pooler connections need Prisma's PgBouncer mode to
// avoid prepared-statement collisions between pooled database sessions.
if (process.env.DATABASE_URL) {
  const databaseUrl = new URL(process.env.DATABASE_URL);
  if (databaseUrl.hostname.toLowerCase().endsWith(".pooler.supabase.com")) {
    databaseUrl.searchParams.set("pgbouncer", "true");
    process.env.DATABASE_URL = databaseUrl.toString();
  }
}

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
  const simple = await db.supplier.upsert({
    where: { internalCode: "datamart_simple" },
    update: {
      enabled: boolEnv("SUPPLIER_SIMPLE_ENABLED", true),
      weight: 100,
      meta: JSON.stringify({ checkoutProvider: "current_store", publicApiBase: "https://api.datamartgh.shop/api/v1", storeSlug: "brivian-ltd" }),
    },
    create: {
      internalCode: "datamart_simple",
      displayName: "DataGHmart",
      storeType: "SIMPLE",
      enabled: boolEnv("SUPPLIER_SIMPLE_ENABLED", true),
      apiKeyRef: "DATAMART_SIMPLE_API_KEY",
      webhookSecretRef: "DATAMART_SIMPLE_WEBHOOK_SECRET",
      weight: 100,
      priority: 0,
      meta: JSON.stringify({ checkoutProvider: "current_store", publicApiBase: "https://api.datamartgh.shop/api/v1", storeSlug: "brivian-ltd" }),
    },
  });
  await db.supplier.updateMany({
    where: { internalCode: "datamart_full" },
    data: { enabled: false, weight: 0 },
  });
  console.log(`  SIMPLE store configured (enabled=${simple.enabled}, weight=100); FULL remains disabled.`);

  // 2. Force routing to SIMPLE only until the owner explicitly changes it.
  const existingConfig = await db.routingConfig.findFirst({ orderBy: { updatedAt: "desc" } });
  if (!existingConfig) {
    await db.routingConfig.create({
      data: { mode: "simple_first", simpleWeight: 100, fullWeight: 0, fallbackEnabled: false, minMarginMinor: 100 },
    });
  } else {
    await db.routingConfig.update({
      where: { id: existingConfig.id },
      data: { mode: "simple_first", simpleWeight: 100, fullWeight: 0, fallbackEnabled: false },
    });
  }
  console.log("  Routing config: SIMPLE only (100%), FULL 0%, fallback disabled.");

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
      newValue: "SIMPLE supplier + SIMPLE-only routing verified; FULL disabled; Super Admin provisioned=" + (adminId ? "yes" : "no"),
    },
  });

  console.log("");
  console.log("Bootstrap complete. SIMPLE only; no FULL credentials, products, orders, or payments used.");
  if (!adminId) {
    console.log("  Set ADMIN_EMAIL (+ ADMIN_PASSWORD for a brand-new account) and redeploy to provision the Super Admin login.");
  }
  console.log("  Sign in at /login, then Admin > Suppliers > Test connection + Sync catalogue for SIMPLE only.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
