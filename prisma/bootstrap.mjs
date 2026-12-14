/**
 * DataGHmart bootstrap - production initialization. NOT demo data.
 * Run: npm run db:bootstrap   (after prisma db push)
 *
 * Creates ONLY what a real deployment needs to operate:
 *   1. The Super Admin account (ADMIN_EMAIL / ADMIN_PASSWORD from the environment)
 *   2. The two DataMart store registry rows (datamart_simple, datamart_full) -
 *      credential references only; their real keys live in environment variables
 *   3. The default routing configuration (weighted 50/50, spec section 5.2)
 *
 * Everything else starts EMPTY by design: products appear via live catalogue
 * sync (Admin > Suppliers > Sync), wallet balances via live wallet sync,
 * orders via real customer purchases on Paystack. Safe to re-run (upserts).
 */
import { PrismaClient } from "@prisma/client";
import { randomBytes, scryptSync } from "node:crypto";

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

function intEnv(name, fallback) {
  const v = parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(v) && v >= 0 && v <= 100 ? v : fallback;
}

async function main() {
  console.log("Bootstrapping DataGHmart (real configuration only)...");

  // 1. Super Admin - the operator account. Required env vars, no defaults.
  const email = (process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? "";
  if (!email || !password) {
    throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD must be set in the environment to bootstrap the Super Admin.");
  }
  if (password.length < 8) {
    throw new Error("ADMIN_PASSWORD must be at least 8 characters.");
  }
  const admin = await db.user.upsert({
    where: { email },
    update: {}, // never overwrite an existing password on re-run; rotate via the app
    create: { email, passwordHash: hashPassword(password), role: "super_admin" },
  });
  console.log(`  Super Admin: ${email} (role super_admin, id ${admin.id})`);

  // 2. DataMart store registry - credential REFERENCES only (never raw keys).
  const simple = await db.supplier.upsert({
    where: { internalCode: "datamart_simple" },
    update: {
      enabled: boolEnv("SUPPLIER_SIMPLE_ENABLED", true),
      weight: intEnv("SUPPLIER_SIMPLE_WEIGHT", 50),
    },
    create: {
      internalCode: "datamart_simple",
      displayName: "DataGHmart",
      storeType: "SIMPLE",
      enabled: boolEnv("SUPPLIER_SIMPLE_ENABLED", true),
      apiKeyRef: "DATAMART_SIMPLE_API_KEY",
      webhookSecretRef: "DATAMART_SIMPLE_WEBHOOK_SECRET",
      weight: intEnv("SUPPLIER_SIMPLE_WEIGHT", 50),
      priority: 0,
    },
  });
  const full = await db.supplier.upsert({
    where: { internalCode: "datamart_full" },
    update: {
      enabled: boolEnv("SUPPLIER_FULL_ENABLED", false),
      weight: intEnv("SUPPLIER_FULL_WEIGHT", 50),
    },
    create: {
      internalCode: "datamart_full",
      displayName: "SwiftBundle GH",
      storeType: "FULL",
      enabled: boolEnv("SUPPLIER_FULL_ENABLED", false),
      apiKeyRef: "DATAMART_FULL_API_KEY",
      webhookSecretRef: "DATAMART_FULL_WEBHOOK_SECRET",
      weight: intEnv("SUPPLIER_FULL_WEIGHT", 50),
      priority: 0,
    },
  });
  console.log(`  Store registry: datamart_simple (enabled=${simple.enabled}, weight=${simple.weight}), datamart_full (enabled=${full.enabled}, weight=${full.weight})`);

  // 3. Default routing configuration (weighted-deficit, spec section 5.2/12).
  const existingConfig = await db.routingConfig.findFirst();
  if (!existingConfig) {
    await db.routingConfig.create({
      data: { mode: "weighted", simpleWeight: 50, fullWeight: 50, minMarginMinor: 100 },
    });
    console.log("  Routing config: weighted 50/50, min margin GHS 1.00");
  } else {
    console.log("  Routing config: existing row kept (managed in Super Admin > Routing)");
  }

  await db.auditLog.create({
    data: {
      actorId: admin.id,
      action: "system.bootstrap",
      entityType: "platform",
      newValue: "Super Admin + store registry + routing config initialized from environment",
    },
  });

  console.log("");
  console.log("Bootstrap complete. Next steps (all real API calls, need live keys):");
  console.log("  1. Sign in at /login with ADMIN_EMAIL / ADMIN_PASSWORD");
  console.log("  2. Admin > Suppliers > Test connection + Sync catalogue per store");
  console.log("  3. Verify wallet balances, then enable the FULL store after independent verification");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
