/**
 * DataGHmart seed - deterministic demo data for the sandbox/development build.
 * Run: npm run db:seed   (after db:push:sqlite or db:push:postgres)
 *
 * Passwords here are DEMO ONLY credentials, documented in the README.
 * Format matches src/lib/auth.ts: "scrypt:<salt>:<hash>" (scryptSync, 64 bytes).
 */
import { PrismaClient } from "@prisma/client";
import { randomBytes, scryptSync } from "node:crypto";

const db = new PrismaClient();

function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

function hashPasswordStable(password, salt) {
  return `scrypt:${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}

const GHS = (v) => Math.round(v * 100);

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("The demo seed is disabled in production; it deletes application data and creates demo accounts.");
  }
  console.log("Seeding DataGHmart demo data...");

  // wipe (dependency order)
  await db.platformLedgerEntry.deleteMany();
  await db.resellerEarningsLedger.deleteMany();
  await db.paymentEvent.deleteMany();
  await db.refund.deleteMany();
  await db.paymentIntent.deleteMany();
  await db.supplierOrderAttempt.deleteMany();
  await db.fulfilmentClaim.deleteMany();
  await db.routingDecision.deleteMany();
  await db.internalOrder.deleteMany();
  await db.quote.deleteMany();
  await db.customerSupplierAssignment.deleteMany();
  await db.walletSnapshot.deleteMany();
  await db.webhookEvent.deleteMany();
  await db.auditLog.deleteMany();
  await db.supplierCatalogueProduct.deleteMany();
  await db.product.deleteMany();
  await db.routingConfig.deleteMany();
  await db.supplier.deleteMany();
  await db.reseller.deleteMany();
  await db.customer.deleteMany();
  await db.user.deleteMany();

  // ------------------------------------------------------------- users
  const admin = await db.user.create({
    data: {
      email: "admin@dataghmart.com",
      passwordHash: hashPasswordStable("Admin@123", "d3m0salt-admin"),
      role: "super_admin",
    },
  });
  const resellerUser = await db.user.create({
    data: {
      email: "reseller@dataghmart.com",
      passwordHash: hashPasswordStable("Reseller@123", "d3m0salt-reseller"),
      role: "reseller",
    },
  });
  const customerUser = await db.user.create({
    data: {
      email: "customer@dataghmart.com",
      passwordHash: hashPasswordStable("Customer@123", "d3m0salt-customer"),
      role: "customer",
    },
  });

  const reseller = await db.reseller.create({
    data: {
      userId: resellerUser.id,
      code: "BRIGHT10",
      commissionBp: 500,
    },
  });

  const kwame = await db.customer.create({
    data: {
      userId: customerUser.id,
      normalizedPhone: "+233241234567",
      email: "customer@dataghmart.com",
      resellerId: reseller.id,
    },
  });
  const ama = await db.customer.create({
    data: { normalizedPhone: "+233201112233", email: "ama@example.com" },
  });
  const kofi = await db.customer.create({
    data: { normalizedPhone: "+233553344556", resellerId: reseller.id },
  });

  // ------------------------------------------------------------- suppliers
  const simple = await db.supplier.create({
    data: {
      internalCode: "datamart_simple",
      displayName: "DataGHmart",
      storeType: "SIMPLE",
      enabled: true,
      apiKeyRef: "DATAMART_SIMPLE_API_KEY",
      webhookSecretRef: "DATAMART_SIMPLE_WEBHOOK_SECRET",
      weight: 50,
      priority: 0,
      healthStatus: "healthy",
      lastHealthyAt: new Date(),
      meta: JSON.stringify({
        depositMinor: GHS(2500),
        earningsAvailableMinor: GHS(1235.5),
        earningsPendingMinor: GHS(452),
        failureRatePct: 5,
        timeoutRatePct: 4,
        latencyMs: 450,
      }),
    },
  });
  const full = await db.supplier.create({
    data: {
      internalCode: "datamart_full",
      displayName: "SwiftBundle GH",
      storeType: "FULL",
      enabled: true,
      apiKeyRef: "DATAMART_FULL_API_KEY",
      webhookSecretRef: "DATAMART_FULL_WEBHOOK_SECRET",
      weight: 50,
      priority: 0,
      healthStatus: "healthy",
      lastHealthyAt: new Date(),
      meta: JSON.stringify({
        depositMinor: GHS(4100),
        earningsAvailableMinor: GHS(2103.75),
        earningsPendingMinor: GHS(889.25),
        failureRatePct: 3,
        timeoutRatePct: 2,
        latencyMs: 380,
      }),
    },
  });

  await db.customerSupplierAssignment.create({
    data: { customerId: kwame.id, supplierId: simple.id, assignmentStatus: "confirmed" },
  });
  await db.customerSupplierAssignment.create({
    data: { customerId: ama.id, supplierId: full.id, assignmentStatus: "confirmed" },
  });

  await db.routingConfig.create({
    data: { mode: "weighted", simpleWeight: 50, fullWeight: 50, minMarginMinor: 100 },
  });

  // ------------------------------------------------------------- catalogue
  // Canonical SKUs with illustrative retail prices (configurable in admin).
  const catalogue = [
    // [sku, network, capacityGb, retail GHS, simple cost GHS, full cost GHS, simpleAvail, fullAvail]
    ["MTN-1GB",  "MTN", 1,  5.5,  4.55, 4.62, true,  true],
    ["MTN-2GB",  "MTN", 2,  10.5, 8.85, 8.98, true,  true],
    ["MTN-3GB",  "MTN", 3,  15,   12.6, 12.8, true,  true],
    ["MTN-4GB",  "MTN", 4,  19.5, 16.4, 16.65, true, true],
    ["MTN-5GB",  "MTN", 5,  24,   20.1, 20.4, true,  true],
    ["MTN-10GB", "MTN", 10, 44,   37.2, 37.85, true, true],
    ["MTN-15GB", "MTN", 15, 62,   52.5, 53.3, true,  true],
    ["MTN-20GB", "MTN", 20, 80,   68,   68.9, true,  true],
    ["TLC-5GB",  "TELECEL", 5,  23, 19.6, 19.35, false, true],
    ["TLC-10GB", "TELECEL", 10, 42, 36.1, 35.6,  true,  true],
    ["TLC-15GB", "TELECEL", 15, 60, 51.8, 51.1,  true,  true],
    ["TLC-20GB", "TELECEL", 20, 78, 67.6, 66.7,  true,  true],
    ["AT-5GB",   "AIRTELTIGO", 5,  21, 17.7, 17.9, true, true],
    ["AT-10GB",  "AIRTELTIGO", 10, 39, 33.2, 33.5, true, true],
    ["AT-15GB",  "AIRTELTIGO", 15, 56, 47.9, 48.3, true, true],
    ["AT-20GB",  "AIRTELTIGO", 20, 72, 61.8, 62.4, true, true],
  ];

  const upstream = { MTN: "YELLO", TELECEL: "TELECEL", AIRTELTIGO: "AT_PREMIUM" };
  const networkLabel = { MTN: "MTN", TELECEL: "Telecel", AIRTELTIGO: "AirtelTigo" };
  const now = new Date();

  for (let i = 0; i < catalogue.length; i++) {
    const [sku, network, gb, retail, costSimple, costFull, simpleAvail, fullAvail] = catalogue[i];
    await db.product.create({
      data: {
        sku,
        network,
        capacityGb: gb,
        displayName: `${networkLabel[network]} ${gb}GB Data Bundle`,
        sellingPriceMinor: GHS(retail),
        sortOrder: i,
        lastSyncedAt: now,
      },
    });
    await db.supplierCatalogueProduct.create({
      data: {
        supplierId: simple.id,
        upstreamProductId: `SP-${sku}`,
        canonicalSku: sku,
        network: upstream[network],
        capacityGb: gb,
        supplierCostMinor: GHS(costSimple),
        availability: simpleAvail ? "available" : "unavailable",
        syncedAt: now,
      },
    });
    await db.supplierCatalogueProduct.create({
      data: {
        supplierId: full.id,
        upstreamProductId: `SF-${sku}`,
        canonicalSku: sku,
        network: upstream[network],
        capacityGb: gb,
        supplierCostMinor: GHS(costFull),
        availability: fullAvail ? "available" : "unavailable",
        syncedAt: now,
      },
    });
  }

  // ------------------------------------------------------------- demo orders
  const rows = [
    {
      ref: "DGH-7KQ2X1", customer: kwame, sku: "MTN-2GB", gb: 2, recipient: "+233241234567",
      price: GHS(10.5), cost: GHS(8.85), payment: "payment_verified", supplier: "completed",
      home: simple.id, actual: simple.id, provider: "mock",
    },
    {
      ref: "DGH-3MF9ZT", customer: ama, sku: "TLC-10GB", gb: 10, recipient: "+233201112233",
      price: GHS(42), cost: GHS(35.6), payment: "payment_verified", supplier: "completed",
      home: full.id, actual: full.id, provider: "mock",
    },
    {
      ref: "DGH-QW8L4N", customer: kofi, sku: "MTN-5GB", gb: 5, recipient: "+233553344556",
      price: GHS(24), cost: GHS(20.4), payment: "payment_verified", supplier: "supplier_processing",
      home: simple.id, actual: full.id, provider: "mock",
    },
    {
      ref: "DGH-BN5V7C", customer: kwame, sku: "AT-10GB", gb: 10, recipient: "+233241234567",
      price: GHS(39), cost: GHS(33.2), payment: "awaiting_payment", supplier: "none",
      home: simple.id, actual: null, provider: "mock",
    },
    {
      ref: "DGH-TD2R8H", customer: ama, sku: "MTN-1GB", gb: 1, recipient: "+233201112233",
      price: GHS(5.5), cost: GHS(4.62), payment: "payment_verified", supplier: "manual_review",
      home: full.id, actual: null, provider: "mock", ambiguous: true,
    },
    {
      ref: "DGH-JP6Y3D", customer: kofi, sku: "TLC-15GB", gb: 15, recipient: "+233553344556",
      price: GHS(60), cost: GHS(51.1), payment: "refunded", supplier: "supplier_failed",
      home: simple.id, actual: simple.id, provider: "mock",
    },
  ];

  let dayOffset = 6;
  for (const r of rows) {
    dayOffset -= 1;
    const created = new Date(Date.now() - dayOffset * 26 * 3600 * 1000);
    const order = await db.internalOrder.create({
      data: {
        publicReference: r.ref,
        customerId: r.customer.id,
        resellerId: r.customer.resellerId ?? null,
        sku: r.sku,
        network: r.sku.split("-")[0] === "TLC" ? "TELECEL" : r.sku.split("-")[0] === "AT" ? "AIRTELTIGO" : "MTN",
        capacityGb: r.gb,
        recipient: r.recipient,
        sellingPriceMinor: r.price,
        paymentStatus: r.payment,
        supplierStatus: r.supplier,
        homeSupplierId: r.home,
        actualSupplierId: r.actual,
        createdAt: created,
        updatedAt: created,
      },
    });

    const intent = await db.paymentIntent.create({
      data: {
        internalOrderId: order.id,
        provider: r.provider,
        providerReference: `MOCK-${r.ref}`,
        amountMinor: r.price,
        status: r.payment === "awaiting_payment" ? "created" : r.payment,
        checkoutUrl: `/pay/${r.ref}`,
        verifiedAt: r.payment === "payment_verified" || r.payment === "refunded" ? created : null,
        createdAt: created,
      },
    });

    if (r.ambiguous) {
      await db.supplierOrderAttempt.create({
        data: {
          internalOrderId: order.id,
          supplierId: r.home,
          idempotencyKey: `seed-${r.ref}-a1`,
          requestPayloadHash: "seedhash",
          attemptNumber: 1,
          status: "ambiguous",
          responseHttpStatus: 504,
          responseCode: "connection_lost",
          submittedAt: created,
        },
      });
      await db.routingDecision.create({
        data: {
          orderId: order.id,
          phase: "reconciliation",
          candidates: JSON.stringify([{ supplier: r.home, status: "ambiguous" }]),
          chosenSupplierId: null,
          reason: "Supplier POST timed out; awaiting reconciliation before any fallback.",
          createdAt: created,
        },
      });
    } else if (r.actual) {
      await db.supplierOrderAttempt.create({
        data: {
          internalOrderId: order.id,
          supplierId: r.actual,
          idempotencyKey: `seed-${r.ref}-a1`,
          supplierReference: r.supplier === "supplier_failed" ? null : `SIM-${r.ref.slice(-6)}`,
          requestPayloadHash: "seedhash",
          responseHttpStatus: r.supplier === "supplier_failed" ? 422 : 201,
          responseCode: r.supplier === "supplier_failed" ? "insufficient_balance" : "order_created",
          attemptNumber: 1,
          status: r.supplier === "supplier_failed" ? "failed" : "accepted",
          resolutionStatus: r.supplier,
          submittedAt: created,
          resolvedAt: created,
        },
      });
    }

    // ledger for financially settled orders
    if (r.payment === "payment_verified" || r.payment === "refunded") {
      await db.platformLedgerEntry.create({
        data: { orderId: order.id, entryType: "sale", amountMinor: r.price, createdAt: created },
      });
      if (r.cost) {
        await db.platformLedgerEntry.create({
          data: { orderId: order.id, entryType: "supplier_cost", amountMinor: -r.cost, createdAt: created },
        });
      }
      await db.platformLedgerEntry.create({
        data: { orderId: order.id, entryType: "gateway_fee", amountMinor: -Math.round(r.price * 0.0195), createdAt: created },
      });
      if (r.customer.resellerId) {
        const credit = Math.round(r.price * 0.05);
        await db.platformLedgerEntry.create({
          data: { orderId: order.id, entryType: "commission", amountMinor: -credit, createdAt: created },
        });
        await db.resellerEarningsLedger.create({
          data: {
            resellerId: r.customer.resellerId,
            orderId: order.id,
            creditMinor: credit,
            status: r.supplier === "completed" ? "available" : "pending",
            createdAt: created,
          },
        });
      }
      if (r.payment === "refunded") {
        await db.platformLedgerEntry.create({
          data: { orderId: order.id, entryType: "refund", amountMinor: -r.price, createdAt: created },
        });
      }
    }
  }

  // wallet snapshots (two recent points per supplier)
  for (const [s, dep, av, pend] of [
    [simple, GHS(2560), GHS(1180), GHS(430)],
    [simple, GHS(2500), GHS(1235.5), GHS(452)],
    [full, GHS(4165), GHS(2055), GHS(860)],
    [full, GHS(4100), GHS(2103.75), GHS(889.25)],
  ]) {
    await db.walletSnapshot.create({
      data: {
        supplierId: s.id,
        depositMinor: dep,
        earningsAvailableMinor: av,
        earningsPendingMinor: pend,
        capturedAt: new Date(Date.now() - Math.random() * 3 * 3600 * 1000),
      },
    });
  }

  await db.auditLog.create({
    data: {
      actorId: admin.id,
      action: "system.seed",
      entityType: "platform",
      newValue: "Deterministic demo dataset loaded",
    },
  });

  console.log("Seed complete.");
  console.log("  Super Admin : admin@dataghmart.com / Admin@123");
  console.log("  Reseller    : reseller@dataghmart.com / Reseller@123");
  console.log("  Customer    : customer@dataghmart.com / Customer@123");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
