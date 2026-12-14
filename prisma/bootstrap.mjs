/**
 * DataGHmart bootstrap - production initialization. NOT demo data.
 * Run: npm run db:bootstrap   (after prisma db push)
 *
 * Creates ONLY what a real deployment needs to operate:
 *   1. The Super Admin account (ADMIN_EMAIL / ADMIN_PASSWORD from the environment)
 *   2. The DataMart SIMPLE store registry row (credential reference only)
 *   3. SIMPLE-only routing; any existing FULL supplier remains disabled
 *
 * Everything else starts EMPTY by design: products appear via live catalogue
 * sync (Admin > Suppliers > Sync), wallet balances via live wallet sync,
 * orders via real customer purchases on Paystack. Safe to re-run (upserts).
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

  // 1. Super Admin - promote the configured existing account only by the owner's authorization.
  const email = (process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? "";
  if (!email) {
    throw new Error("ADMIN_EMAIL must be set in the environment to bootstrap the Super Admin.");
  }
  const existingAdmin = await db.user.findUnique({ where: { email } });
  if (!existingAdmin && (!password || password.length < 8)) {
    throw new Error("ADMIN_PASSWORD must be at least 8 characters.");
  }
  const admin = await db.user.upsert({
    where: { email },
    update: { role: "super_admin" }, // authorized role promotion only; preserve existing password
    create: { email, passwordHash: hashPassword(password), role: "super_admin" },
  });
  if (admin.role !== "super_admin") {
    throw new Error("Configured account role could not be set to Super Admin.");
  }
  console.log("  Super Admin account initialized.");

  // 2. DataMart store registry - credential REFERENCES only (never raw keys).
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

  // 3. Force routing to SIMPLE only until the owner explicitly changes it.
  const existingConfig = await db.routingConfig.findFirst();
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

  await db.auditLog.create({
    data: {
      actorId: admin.id,
      action: "system.bootstrap",
      entityType: "platform",
      oldValue: existingAdmin ? `role:${existingAdmin.role}` : null,
      newValue: "role:super_admin; SIMPLE supplier + SIMPLE-only routing initialized; FULL disabled",
    },
  });

  console.log("");
  console.log("Bootstrap complete. SIMPLE only; no FULL credentials, products, orders, or payments used.");
  console.log("  1. Sign in at /login with the account's current password (existing passwords are not changed).");
  console.log("  2. Admin > Suppliers > Test connection + Sync catalogue for SIMPLE only");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
