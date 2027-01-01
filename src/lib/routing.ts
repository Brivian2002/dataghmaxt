/**
 * Supplier routing engine (Technical Specification sections 4, 5, 12).
 *
 * Two separate decisions:
 *  1. Home-supplier assignment  - weighted-deficit, once per new customer.
 *  2. Per-order routing         - fresh eligibility checks for every paid order.
 *
 * Safe fallback: an ambiguous supplier outcome is ALWAYS reconciled with the
 * original store (same idempotency key) before any alternative is attempted.
 */
import { createHash, randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { getAdapterFor, peekRate, tryConsumeRate, type SupplierRow } from "@/lib/suppliers";
import { ATTEMPT_STATUS, PAYMENT_STATUS, SUPPLIER_STATUS, newIdempotencyKey } from "@/lib/state";
import { UPSTREAM_NETWORK } from "@/lib/phone";
import { marginMinor } from "@/lib/money";
import { isNetworkForcedOutOfStock } from "@/lib/network-availability-state";
import { writeAudit } from "@/lib/audit";
import { getCurrentStoreProduct } from "@/lib/current-store";
type PrismaTx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

// Public tracking refreshes every few seconds. Throttle upstream status calls
// per order so one open tracker cannot consume the supplier's API budget.
const orderStatusPollAt = new Map<string, number>();
const ORDER_STATUS_POLL_INTERVAL_MS = 45_000;

interface CandidateEvaluation {
  supplierId: string;
  displayName: string;
  eligible: boolean;
  reasons: string[];
  score: number;
  costMinor?: number;
}

const HEALTH_FRESH_MS = 5 * 60 * 1000;

function asSupplierRow(s: {
  id: string;
  internalCode: string;
  displayName: string;
  storeType: string;
  enabled: boolean;
  apiKeyRef: string;
  meta: string | null;
  healthStatus?: string;
  lastHealthyAt?: Date | null;
}): SupplierRow {
  return s;
}

// ---------------------------------------------------------------- config

export async function getRoutingConfig() {
  const existing = await db.routingConfig.findFirst({ orderBy: { updatedAt: "desc" } });
  if (existing) return existing;
  return db.routingConfig.create({ data: { mode: "weighted", simpleWeight: 50, fullWeight: 50 } });
}

// ---------------------------------------------------------------- home assignment (12.1)

/**
 * Weighted, balanced assignment. Deficit_i = (N + 1) * Weight_i - AssignedCount_i.
 * Largest deficit wins; exact ties resolved with secure random choice.
 * Runs in a transaction; unique(customerId) is the concurrency backstop.
 */
export async function assignHomeSupplier(customerId: string): Promise<{ supplierId: string; created: boolean }> {
  const existing = await db.customerSupplierAssignment.findUnique({ where: { customerId } });
  if (existing) return { supplierId: existing.supplierId, created: false };

  const config = await getRoutingConfig();
  const suppliers = await db.supplier.findMany({ where: { enabled: true } });
  if (suppliers.length === 0) throw new Error("No supplier available for assignment");

  const counts = await db.customerSupplierAssignment.groupBy({
    by: ["supplierId"],
    _count: { _all: true },
  });
  const assignedCount = (id: string) => counts.find((c) => c.supplierId === id)?._count._all ?? 0;
  const total = counts.reduce((acc, c) => acc + c._count._all, 0);

  const weightFor = (internalCode: string) =>
    config.mode === "simple_first"
      ? internalCode === "datamart_simple"
        ? 100
        : 0
      : config.mode === "full_first"
        ? internalCode === "datamart_full"
          ? 100
          : 0
        : internalCode === "datamart_simple"
          ? config.simpleWeight
          : config.fullWeight;

  const scored = suppliers.map((s) => {
    const w = weightFor(s.internalCode);
    const deficit = (total + 1) * (w / 100) - assignedCount(s.id);
    return { supplier: s, deficit, weight: w };
  });
  const maxDeficit = Math.max(...scored.map((s) => s.deficit));
  const leaders = scored.filter((s) => Math.abs(s.deficit - maxDeficit) < 1e-9);
  const winner = leaders[Math.floor(Math.random() * leaders.length)].supplier;

  const created = await db.customerSupplierAssignment
    .create({
      data: {
        customerId,
        supplierId: winner.id,
        assignmentStatus: "provisional",
        sourceConfigVersion: config.version,
      },
    })
    .then((a) => true)
    .catch(() => false); // unique(customerId) backstop for concurrent signups

  if (!created) {
    const raced = await db.customerSupplierAssignment.findUnique({ where: { customerId } });
    if (!raced) throw new Error("Assignment failed");
    return { supplierId: raced.supplierId, created: false };
  }

  await db.routingDecision.create({
    data: {
      orderId: null,
      phase: "assignment",
      candidates: JSON.stringify(scored.map((s) => ({ supplierId: s.supplier.id, name: s.supplier.displayName, deficit: Number(s.deficit.toFixed(3)), weight: s.weight }))),
      chosenSupplierId: winner.id,
      reason: `Weighted-deficit assignment (N=${total}, mode=${config.mode} ${config.simpleWeight}/${config.fullWeight})`,
    },
  });
  return { supplierId: winner.id, created };
}

// ---------------------------------------------------------------- per-order eligibility (4.5)

async function evaluateCandidate(
  supplier: SupplierRow,
  order: { network: string; capacityGb: number; sellingPriceMinor: number; resellerId?: string | null },
  config: { minMarginMinor: number; maxFailureRate: number },
  excludeIds: Set<string>
): Promise<CandidateEvaluation> {
  const reasons: string[] = [];
  const result: CandidateEvaluation = { supplierId: supplier.id, displayName: supplier.displayName, eligible: false, reasons, score: 0 };

  if (excludeIds.has(supplier.id)) {
    reasons.push("Excluded after earlier failure/ambiguity in this fulfilment");
    return result;
  }
  if (!supplier.enabled) {
    reasons.push("Supplier disabled by admin");
    return result;
  }
  if (supplier.healthStatus !== "healthy" || !supplier.lastHealthyAt || Date.now() - supplier.lastHealthyAt.getTime() > HEALTH_FRESH_MS) {
    reasons.push("Health check stale or unhealthy");
    return result;
  }

  // Supplier selection still requires an active, in-stock catalogue row. The
  // global switch is checked before fulfillment starts, above.
  const product = await db.supplierCatalogueProduct.findFirst({
    where: {
      supplierId: supplier.id,
      capacityGb: order.capacityGb,
      isActive: true,
      availability: "available",
      network: UPSTREAM_NETWORK[order.network] ?? order.network,
    },
  });
  if (!product) {
    reasons.push("Network/capacity not available in this store's catalogue");
    return result;
  }
  result.costMinor = product.supplierCostMinor;

  const latestSnapshot = await db.walletSnapshot.findFirst({ where: { supplierId: supplier.id }, orderBy: { capturedAt: "desc" } });
  if (!latestSnapshot || latestSnapshot.depositMinor < product.supplierCostMinor) {
    reasons.push("Store deposit snapshot missing or below base cost");
    return result;
  }

  const grossMarginMinor = marginMinor(order.sellingPriceMinor, product.supplierCostMinor);
  if (grossMarginMinor < 0) {
    reasons.push("Order price is below supplier cost");
    return result;
  }
  // Reseller prices are explicitly configured by the admin/reseller hierarchy.
  // Do not block a valid positive reseller margin merely because it is below the
  // stricter main-store minimum-margin policy. Never dispatch below cost.
  if (!order.resellerId && grossMarginMinor < config.minMarginMinor) {
    reasons.push("Main-store order below minimum gross margin rule");
    return result;
  }

  const recent = await db.supplierOrderAttempt.findMany({
    where: { supplierId: supplier.id },
    orderBy: { submittedAt: "desc" },
    take: 20,
  });
  if (recent.length >= 5) {
    const failures = recent.filter((a) => a.status === ATTEMPT_STATUS.FAILED || a.status === ATTEMPT_STATUS.AMBIGUOUS).length;
    const rate = Math.round((failures / recent.length) * 100);
    if (rate > config.maxFailureRate) {
      reasons.push(`Recent failure rate ${rate}% exceeds threshold ${config.maxFailureRate}%`);
      return result;
    }
  }

  if (!peekRate(supplier.id)) {
    reasons.push("Rate-limit capacity reserved; try again shortly");
    return result;
  }

  reasons.push("Eligible");
  result.eligible = true;

  // Deterministic ranking score (section 4.5): home preference, weights, cost, health, priority.
  const weights = await db.supplier.findMany({ where: { enabled: true }, select: { id: true, weight: true, priority: true } });
  const meta = weights.find((w) => w.id === supplier.id);
  result.score =
    (supplier.priority ?? 0) * 10 +
    (meta?.weight ?? 0) +
    Math.min(100, Math.floor(marginMinor(order.sellingPriceMinor, product.supplierCostMinor) / 10)) -
    Math.floor(product.supplierCostMinor / 100);
  return result;
}

async function customerHomeSupplierId(customerId: string): Promise<string | null> {
  const a = await db.customerSupplierAssignment.findUnique({ where: { customerId }, select: { supplierId: true } });
  return a?.supplierId ?? null;
}

export async function selectOrderSupplier(
  order: { id: string; customerId: string; network: string; capacityGb: number; sellingPriceMinor: number; resellerId?: string | null },
  options: { excludeIds?: string[]; phase?: string } = {}
): Promise<{ supplier: SupplierRow; costMinor: number } | { none: true; evaluations: CandidateEvaluation[] }> {
  const config = await getRoutingConfig();
  const excludeIds = new Set(options.excludeIds ?? []);
  const suppliers = await db.supplier.findMany({ where: { enabled: true } });

  // Lazy health refresh: eligibility needs a fresh probe (5 min TTL). Without a
  // running cron (sandbox/preview), dispatch-time is exactly when to re-probe.
  for (const s of suppliers) {
    if (s.healthStatus !== "healthy" || !s.lastHealthyAt || Date.now() - s.lastHealthyAt.getTime() > HEALTH_FRESH_MS) {
      await healthCheckSupplier(s.id);
    }
  }
  // Wallet snapshots normally come from the scheduled worker, but a paid
  // order must not be blocked simply because that daily snapshot is missing or
  // stale. Refresh the balance immediately before evaluating dispatch.
  for (const s of suppliers) {
    await snapshotWallet(s.id).catch(() => undefined);
  }
  const fresh = await db.supplier.findMany({ where: { enabled: true } });

  const evaluations: CandidateEvaluation[] = [];
  for (const s of fresh) {
    evaluations.push(await evaluateCandidate(asSupplierRow(s), order, config, excludeIds));
  }

  const homeId = await customerHomeSupplierId(order.customerId);
  const eligible = evaluations.filter((e) => e.eligible);
  if (eligible.length === 0) {
    await db.routingDecision.create({
      data: {
        orderId: order.id,
        phase: options.phase ?? "per_order",
        candidates: JSON.stringify(evaluations),
        chosenSupplierId: null,
        reason: `No eligible supplier: ${evaluations.map((e) => `${e.displayName}: ${e.reasons.join(", ") || "not eligible"}`).join("; ")}`,
      },
    });
    return { none: true, evaluations };
  }

  eligible.sort((a, b) => {
    const homeA = a.supplierId === homeId ? 1000 : 0;
    const homeB = b.supplierId === homeId ? 1000 : 0;
    if (homeB !== homeA) return homeB - homeA;
    if (b.score !== a.score) return b.score - a.score;
    return a.supplierId < b.supplierId ? -1 : 1; // deterministic tie-break
  });

  const winner = eligible[0];
  const winnerRow = asSupplierRow(fresh.find((s) => s.id === winner.supplierId)!);
  await db.routingDecision.create({
    data: {
      orderId: order.id,
      phase: options.phase ?? "per_order",
      candidates: JSON.stringify(evaluations.map((e) => ({ ...e, homePreferred: e.supplierId === homeId }))),
      chosenSupplierId: winner.supplierId,
      reason:
        winner.supplierId === homeId
          ? "Home supplier preferred; eligible and ranked first"
          : "Highest-ranked eligible supplier",
    },
  });
  return { supplier: winnerRow, costMinor: winner.costMinor! };
}

// ---------------------------------------------------------------- fulfilment (12.3)

export type FulfilResult =
  | { outcome: "completed" | "processing"; supplierId: string; reference: string | null }
  | { outcome: "needs_reconciliation"; supplierId: string }
  | { outcome: "failed_no_eligible"; reason: string }
  | { outcome: "failed_refund_pending"; reason: string }
  | { outcome: "manual_review"; reason: string }
  | { outcome: "skipped"; reason: string };

export async function fulfilPaidOrder(orderId: string): Promise<FulfilResult> {
  const order = await db.internalOrder.findUnique({ where: { id: orderId } });
  if (!order) return { outcome: "skipped", reason: "Order not found" };
  if (order.paymentStatus !== PAYMENT_STATUS.PAYMENT_VERIFIED) {
    return { outcome: "skipped", reason: `Payment not verified (${order.paymentStatus})` };
  }
  if (order.supplierStatus === SUPPLIER_STATUS.MANUAL_REVIEW) {
    return { outcome: "skipped", reason: "Order is held for manual review" };
  }

  // The switch cannot cancel a hosted payment, but it can stop our own supplier
  // dispatch when a previously issued checkout is paid after the switch turns ON.
  if (await isNetworkForcedOutOfStock(order.network)) {
    const reason = `The global ${order.network} switch is ON; delivery is held for manual review`;
    await db.internalOrder.update({ where: { id: order.id }, data: { supplierStatus: SUPPLIER_STATUS.MANUAL_REVIEW } });
    await writeAudit({
      action: "order.fulfilment.network_switch_hold",
      entityType: "internal_order",
      entityId: order.id,
      newValue: { network: order.network, reason },
    });
    return { outcome: "manual_review", reason };
  }

  const currentProduct = await getCurrentStoreProduct(order.sku, {
    requireFreshStock: true,
    resellerId: order.resellerId,
  });
  if (!currentProduct) {
    const reason = `The selected ${order.network} bundle is no longer confirmed available; delivery is held for manual review`;
    await db.internalOrder.update({ where: { id: order.id }, data: { supplierStatus: SUPPLIER_STATUS.MANUAL_REVIEW } });
    await writeAudit({
      action: "order.fulfilment.bundle_stock_hold",
      entityType: "internal_order",
      entityId: order.id,
      newValue: { sku: order.sku, network: order.network, reason },
    });
    return { outcome: "manual_review", reason };
  }

  // One fulfilment claim per paid order, enforced by the database (section 7.2).
  let claim;
  try {
    claim = await db.fulfilmentClaim.create({ data: { internalOrderId: order.id } });
  } catch {
    return { outcome: "skipped", reason: "Fulfilment claim already exists" };
  }

  try {
    const excluded: string[] = [];
    const config = await getRoutingConfig();
    const maxDispatches = config.fallbackEnabled ? 2 : 1;

    for (let i = 0; i < maxDispatches; i++) {
      const selection = await selectOrderSupplier(order, { excludeIds: excluded, phase: i === 0 ? "per_order" : "fallback" });
      if ("none" in selection) {
        await db.internalOrder.update({
          where: { id: order.id },
          data: { supplierStatus: excluded.length ? SUPPLIER_STATUS.SUPPLIER_FAILED : SUPPLIER_STATUS.DISPATCH_PENDING },
        });
        if (excluded.length) {
          await db.internalOrder.update({ where: { id: order.id }, data: { paymentStatus: PAYMENT_STATUS.REFUND_PENDING } });
          return { outcome: "failed_refund_pending", reason: "No eligible supplier after fallback" };
        }
        // Nothing was submitted to any store - release the claim so the ops
        // cron can retry this order once health/catalogue recovers.
        await db.fulfilmentClaim.delete({ where: { id: claim.id } }).catch(() => undefined);
        return {
          outcome: "failed_no_eligible",
          reason: `No eligible supplier: ${selection.evaluations.map((e) => `${e.displayName}: ${e.reasons.join(", ") || "not eligible"}`).join("; ")}`,
        };
      }

      const { supplier, costMinor } = selection;
      const idempotencyKey = newIdempotencyKey();
      const payloadHash = createHash("sha256").update(`${order.id}:${supplier.id}:${order.recipient}:${order.capacityGb}`).digest("hex");

      // Persist attempt BEFORE the network call (section 5.2).
      const attempt = await db.supplierOrderAttempt.create({
        data: {
          internalOrderId: order.id,
          supplierId: supplier.id,
          idempotencyKey,
          requestPayloadHash: payloadHash,
          costMinor,
          attemptNumber: i + 1,
          status: ATTEMPT_STATUS.SUBMITTED,
        },
      });
      await db.internalOrder.update({ where: { id: order.id }, data: { supplierStatus: SUPPLIER_STATUS.DISPATCH_PENDING, actualSupplierId: supplier.id } });

      const adapter = getAdapterFor(asSupplierRow(supplier));
      let result;
      try {
        result = await adapter.placeOrder(
          { recipient: order.recipient, network: UPSTREAM_NETWORK[order.network] ?? order.network, capacityGb: order.capacityGb, costMinor },
          idempotencyKey
        );
      } catch (e) {
        result = { outcome: "ambiguous" as const, supplierReference: null, httpStatus: null, code: "network_error", message: e instanceof Error ? e.message : String(e) };
      }

      await db.supplierOrderAttempt.update({
        where: { id: attempt.id },
        data: {
          status:
            result.outcome === "accepted"
              ? ATTEMPT_STATUS.ACCEPTED
              : result.outcome === "definitely_rejected"
                ? ATTEMPT_STATUS.FAILED
                : result.outcome === "duplicate_pending"
                  ? ATTEMPT_STATUS.DUPLICATE_PENDING
                  : ATTEMPT_STATUS.AMBIGUOUS,
          supplierReference: result.supplierReference,
          responseHttpStatus: result.httpStatus,
          responseCode: result.code,
          resolvedAt: result.outcome === "accepted" || result.outcome === "definitely_rejected" ? new Date() : null,
        },
      });

      if (result.outcome === "accepted" && result.supplierReference) {
        await db.internalOrder.update({
          where: { id: order.id },
          data: { supplierStatus: SUPPLIER_STATUS.SUPPLIER_PROCESSING, actualSupplierId: supplier.id },
        });
        // Poll once; stores usually confirm on the next call - otherwise the
        // reconcile job completes the order from the supplier's own status.
        const poll = await adapter.getOrder(result.supplierReference).catch(() => null);
        // An accepted response means queued/processing, not delivered.
        if (poll?.code === "order_completed") {
          await markOrderCompleted(order.id, supplier.id, costMinor, result.supplierReference);
          return { outcome: "completed", supplierId: supplier.id, reference: result.supplierReference };
        }
        return { outcome: "processing", supplierId: supplier.id, reference: result.supplierReference };
      }

      if (result.outcome === "definitely_rejected") {
        await db.routingDecision.create({
          data: { orderId: order.id, phase: "fallback", candidates: JSON.stringify([{ supplierId: supplier.id, code: result.code }]), chosenSupplierId: null, reason: `Definite rejection (${result.code}); ${config.fallbackEnabled ? "trying alternative" : "fallback disabled"}` },
        });
        excluded.push(supplier.id);
        continue; // safe: definite rejection allows an alternative
      }

      // Ambiguous or duplicate_pending: NEVER route elsewhere before reconciling (section 5.4).
      await db.routingDecision.create({
        data: { orderId: order.id, phase: "reconciliation", candidates: JSON.stringify([{ supplierId: supplier.id, code: result.code, idempotencyKey }]), chosenSupplierId: supplier.id, reason: `Uncertain outcome (${result.code}); original attempt queued for reconciliation` },
      });
      return { outcome: "needs_reconciliation", supplierId: supplier.id };
    }

    // Exhausted dispatches after definite rejections.
    await db.internalOrder.update({
      where: { id: order.id },
      data: { supplierStatus: SUPPLIER_STATUS.SUPPLIER_FAILED, paymentStatus: PAYMENT_STATUS.REFUND_PENDING },
    });
    return { outcome: "failed_refund_pending", reason: "All eligible suppliers rejected the order" };
  } finally {
    // Keep the claim active only for terminal dispatch outcomes.
    const fresh = await db.internalOrder.findUnique({ where: { id: order.id } });
    if (fresh && [SUPPLIER_STATUS.COMPLETED, SUPPLIER_STATUS.SUPPLIER_FAILED, SUPPLIER_STATUS.CANCELLED].includes(fresh.supplierStatus as never)) {
      await db.fulfilmentClaim.updateMany({ where: { id: claim.id }, data: { status: "resolved", resolvedAt: new Date() } });
    }
  }
}

// ---------------------------------------------------------------- completion & money

export async function markOrderCompleted(orderId: string, supplierId: string, costMinor: number, supplierReference: string): Promise<void> {
  const order = await db.internalOrder.findUnique({ where: { id: orderId }, include: { customer: true } });
  if (!order || ![PAYMENT_STATUS.PAYMENT_VERIFIED, PAYMENT_STATUS.REFUND_PENDING].includes(order.paymentStatus as never)) return;

  // Claim and post every financial row together. A failure rolls back the
  // completion marker too, so the supplier completion can safely be retried.
  await db.$transaction(async (tx) => {
    const claimed = await tx.internalOrder.updateMany({
      where: {
        id: orderId,
        paymentStatus: { in: [PAYMENT_STATUS.PAYMENT_VERIFIED, PAYMENT_STATUS.REFUND_PENDING] },
        financialsPostedAt: null,
      },
      data: {
        supplierStatus: SUPPLIER_STATUS.COMPLETED,
        ...(supplierId ? { actualSupplierId: supplierId } : {}),
        financialsPostedAt: new Date(),
      },
    });
    if (claimed.count === 0) return;

    await tx.fulfilmentClaim.updateMany({
      where: { internalOrderId: orderId, status: "active" },
      data: { status: "resolved", resolvedAt: new Date() },
    });
    await tx.supplierOrderAttempt.updateMany({
      where: { internalOrderId: orderId, supplierReference, status: ATTEMPT_STATUS.ACCEPTED },
      data: { resolutionStatus: SUPPLIER_STATUS.COMPLETED },
    });

    // Prefer a supplier-reported cost; otherwise use only the immutable
    // checkout snapshot. Unknown cost remains unknown, never zero.
    const recordedCost = Number.isSafeInteger(costMinor) && costMinor > 0 ? costMinor : order.costPriceMinor;
    if (recordedCost != null && Number.isSafeInteger(recordedCost) && recordedCost > 0) {
      const existingCost = await tx.platformLedgerEntry.findFirst({ where: { orderId, entryType: "supplier_cost" } });
      if (!existingCost) {
        const reference = costMinor > 0 && supplierReference && !supplierReference.startsWith("checkout-snapshot:")
          ? supplierReference
          : `checkout-snapshot:${order.publicReference}`;
        await tx.platformLedgerEntry.create({
          data: { orderId, entryType: "supplier_cost", amountMinor: -recordedCost, currency: "GHS", reference },
        });
      }
    }

    // A customer-facing reseller share is available only for a verified sale
    // that the supplier has completed successfully.
    if (order.resellerId && order.paymentStatus === PAYMENT_STATUS.PAYMENT_VERIFIED) {
      const { creditResellerForSaleTx } = await import("@/lib/profit");
      await creditResellerForSaleTx(tx, {
        resellerId: order.resellerId,
        reference: order.publicReference,
        sellingPriceMinor: order.sellingPriceMinor,
        basePriceMinor: order.basePriceMinor,
        orderId,
      });
    }
  });
}

/** Repair a bounded batch of verified, completed orders not financially posted by an older run. */
export async function repairCompletedOrderFinancials(limit = 20, resellerId?: string): Promise<{ checked: number; attempted: number; errors: number }> {
  const boundedLimit = Number.isFinite(limit) ? Math.max(1, Math.min(100, Math.floor(limit))) : 20;
  const orders = await db.internalOrder.findMany({
    where: {
      paymentStatus: PAYMENT_STATUS.PAYMENT_VERIFIED,
      supplierStatus: SUPPLIER_STATUS.COMPLETED,
      financialsPostedAt: null,
      ...(resellerId ? { resellerId } : {}),
    },
    orderBy: { createdAt: "asc" },
    take: boundedLimit,
    select: { id: true, publicReference: true, actualSupplierId: true, homeSupplierId: true, costPriceMinor: true },
  });
  let attempted = 0;
  let errors = 0;
  for (const order of orders) {
    attempted += 1;
    try {
      await markOrderCompleted(
        order.id,
        order.actualSupplierId ?? order.homeSupplierId ?? "",
        order.costPriceMinor ?? 0,
        `checkout-snapshot:${order.publicReference}`,
      );
    } catch {
      errors += 1;
    }
  }
  return { checked: orders.length, attempted, errors };
}

/**
 * Repair verified reseller sales that were never posted, including orders
 * whose supplier dispatch is still processing. This deliberately uses
 * the immutable checkout snapshots and the existing idempotent credit engine.
 */
export async function repairMissingResellerProfits(limit = 50, resellerId?: string): Promise<{ checked: number; repaired: number; skipped: number; errors: number }> {
  const boundedLimit = Number.isFinite(limit) ? Math.max(1, Math.min(100, Math.floor(limit))) : 50;
  const orders = await db.internalOrder.findMany({
    where: {
      paymentStatus: PAYMENT_STATUS.PAYMENT_VERIFIED,
      resellerId: resellerId ?? { not: null },
    },
    orderBy: { updatedAt: "asc" },
    take: boundedLimit,
    select: { id: true, resellerId: true, publicReference: true, sellingPriceMinor: true, basePriceMinor: true },
  });
  if (!orders.length) return { checked: 0, repaired: 0, skipped: 0, errors: 0 };

  // Run the idempotent posting/reconciliation helper for every eligible order,
  // not only orders with no reseller-side credit. This repairs legacy partial
  // postings where one side of the reseller/platform ledger is missing.
  const { creditResellerForSale } = await import("@/lib/profit");
  let repaired = 0;
  let skipped = 0;
  let errors = 0;
  for (const order of orders) {
    if (!order.resellerId) { skipped += 1; continue; }
    try {
      const result = await creditResellerForSale({
        resellerId: order.resellerId,
        reference: order.publicReference,
        sellingPriceMinor: order.sellingPriceMinor,
        basePriceMinor: order.basePriceMinor,
        orderId: order.id,
      });
      if (result.credited) repaired += 1;
      else skipped += 1;
    } catch {
      errors += 1;
    }
  }
  return { checked: orders.length, repaired, skipped, errors };
}

/** Refresh a paid in-flight order from the supplier's authoritative status. */
export async function refreshPaidOrderStatus(publicReference: string): Promise<{ polled: boolean; completed: boolean }> {
  const order = await db.internalOrder.findUnique({
    where: { publicReference },
    select: { id: true, paymentStatus: true, supplierStatus: true },
  });
  if (!order || order.paymentStatus !== PAYMENT_STATUS.PAYMENT_VERIFIED) return { polled: false, completed: false };
  if (![SUPPLIER_STATUS.DISPATCH_PENDING, SUPPLIER_STATUS.SUPPLIER_PROCESSING].includes(order.supplierStatus as never)) return { polled: false, completed: false };

  const attempt = await db.supplierOrderAttempt.findFirst({
    where: {
      internalOrderId: order.id,
      status: { in: [ATTEMPT_STATUS.ACCEPTED, ATTEMPT_STATUS.RECONCILED, ATTEMPT_STATUS.SUBMITTED, ATTEMPT_STATUS.AMBIGUOUS, ATTEMPT_STATUS.DUPLICATE_PENDING] },
    },
    orderBy: { submittedAt: "desc" },
    include: { supplier: true },
  });
  if (!attempt) return { polled: false, completed: false };
  const statusReference = attempt.supplierReference ?? (attempt.supplier.internalCode === "datamart_simple" ? attempt.idempotencyKey : null);
  if (!statusReference) return { polled: false, completed: false };

  const now = Date.now();
  const lastPoll = orderStatusPollAt.get(order.id) ?? 0;
  if (now - lastPoll < ORDER_STATUS_POLL_INTERVAL_MS) return { polled: false, completed: false };
  orderStatusPollAt.set(order.id, now);
  if (orderStatusPollAt.size > 2_000) {
    for (const [id, time] of orderStatusPollAt) {
      if (now - time > 30 * 60 * 1000) orderStatusPollAt.delete(id);
    }
  }

  const supplier = asSupplierRow(attempt.supplier);
  const result = await getAdapterFor(supplier).getOrder(statusReference).catch(() => null);
  const completed = result?.code === "order_completed";
  if (completed) {
    await db.supplierOrderAttempt.updateMany({
      where: { id: attempt.id, status: { not: ATTEMPT_STATUS.RECONCILED } },
      data: {
        status: ATTEMPT_STATUS.RECONCILED,
        supplierReference: attempt.supplierReference ?? statusReference,
        resolutionStatus: SUPPLIER_STATUS.COMPLETED,
        resolvedAt: new Date(),
      },
    });
    await markOrderCompleted(order.id, supplier.id, attempt.costMinor ?? 0, statusReference);
  }
  return { polled: result !== null, completed };
}

/** Refund path after permanent supplier failure or admin decision. */
export async function markOrderRefunded(orderId: string, providerReference?: string): Promise<void> {
  const order = await db.internalOrder.findUnique({ where: { id: orderId } });
  if (!order || order.paymentStatus === PAYMENT_STATUS.REFUNDED) return;
  await db.$transaction(async (tx) => {
    const updated = await tx.internalOrder.updateMany({
      where: { id: orderId, paymentStatus: { not: PAYMENT_STATUS.REFUNDED } },
      data: { paymentStatus: PAYMENT_STATUS.REFUNDED, supplierStatus: SUPPLIER_STATUS.CANCELLED },
    });
    if (updated.count === 0) return;
    await tx.fulfilmentClaim.updateMany({ where: { internalOrderId: orderId, status: "active" }, data: { status: "resolved", resolvedAt: new Date() } });
    await tx.platformLedgerEntry.create({
      data: { orderId, entryType: "refund", amountMinor: -order.sellingPriceMinor, currency: "GHS", reference: providerReference ?? "manual" },
    });

    // Reverse each reseller/parent commission once. This keeps available and
    // lifetime earnings aligned with the refunded order while retaining history.
    const earnedRows = await tx.resellerEarningsLedger.findMany({ where: { orderId, creditMinor: { gt: 0 } } });
    for (const earned of earnedRows) {
      const amount = earned.creditMinor - earned.debitMinor;
      if (amount <= 0) continue;
      const reference = `refund-reversal:${order.publicReference}:${earned.id}`;
      const exists = await tx.resellerEarningsLedger.findFirst({ where: { resellerId: earned.resellerId, reference } });
      if (!exists) await tx.resellerEarningsLedger.create({
        data: { resellerId: earned.resellerId, orderId, creditMinor: 0, debitMinor: amount, status: "withdrawn", reference },
      });
      const platformReversal = await tx.platformLedgerEntry.findFirst({ where: { orderId, entryType: "commission", reference: `refund-reversal:${earned.id}` } });
      if (!platformReversal) await tx.platformLedgerEntry.create({
        data: { orderId, entryType: "commission", amountMinor: amount, currency: "GHS", reference: `refund-reversal:${earned.id}` },
      });
    }
  });
}

// ---------------------------------------------------------------- reconciliation (10.3)

/**
 * Reconcile an unresolved attempt by replaying the SAME idempotency key with the
 * original supplier - the documented duplicate-pending behaviour returns the
 * original order instead of creating a new one (section 5.2).
 */
export async function reconcileAttempt(attemptId: string): Promise<{ resolved: boolean; note: string }> {
  const attempt = await db.supplierOrderAttempt.findUnique({ where: { id: attemptId }, include: { order: true, supplier: true } });
  if (!attempt) return { resolved: false, note: "Attempt not found" };
  if (![ATTEMPT_STATUS.AMBIGUOUS, ATTEMPT_STATUS.DUPLICATE_PENDING, ATTEMPT_STATUS.SUBMITTED].includes(attempt.status as never)) {
    return { resolved: false, note: `Attempt already ${attempt.status}` };
  }
  const order = attempt.order;
  if (![PAYMENT_STATUS.PAYMENT_VERIFIED, PAYMENT_STATUS.REFUND_PENDING].includes(order.paymentStatus as never)) {
    return { resolved: false, note: `Order payment state ${order.paymentStatus}; no dispatch reconciliation` };
  }

  const supplier = asSupplierRow(attempt.supplier);
  const adapter = getAdapterFor(supplier);

  // If we have a supplier reference, poll it directly; otherwise replay the same key.
  if (attempt.supplierReference) {
    const poll = await adapter.getOrder(attempt.supplierReference).catch(() => null);
    if (poll?.code === "order_completed") {
      await db.supplierOrderAttempt.update({ where: { id: attempt.id }, data: { status: ATTEMPT_STATUS.RECONCILED, resolutionStatus: SUPPLIER_STATUS.COMPLETED, resolvedAt: new Date() } });
      await markOrderCompleted(order.id, supplier.id, attempt.costMinor ?? 0, attempt.supplierReference!);
      return { resolved: true, note: "Supplier confirmed delivery on poll" };
    }
  }

  const result = await adapter
    .placeOrder(
      {
        recipient: order.recipient,
        network: UPSTREAM_NETWORK[order.network] ?? order.network,
        capacityGb: order.capacityGb,
        costMinor: attempt.costMinor ?? 0,
      },
      attempt.idempotencyKey
    )
    .catch(() => null);

  if (!result) {
    await db.supplierOrderAttempt.update({ where: { id: attempt.id }, data: { attemptNumber: attempt.attemptNumber + 1 } });
    return { resolved: false, note: "Reconciliation call failed; will retry within bounds" };
  }

  if (result.outcome === "accepted" && result.supplierReference) {
    await db.supplierOrderAttempt.update({
      where: { id: attempt.id },
      data: { status: ATTEMPT_STATUS.RECONCILED, supplierReference: result.supplierReference, responseHttpStatus: result.httpStatus, responseCode: result.code, resolutionStatus: SUPPLIER_STATUS.COMPLETED, resolvedAt: new Date() },
    });
    await markOrderCompleted(order.id, supplier.id, attempt.costMinor ?? 0, result.supplierReference);
    return { resolved: true, note: "Original order confirmed via idempotent replay" };
  }

  if (result.outcome === "definitely_rejected") {
    await db.supplierOrderAttempt.update({ where: { id: attempt.id }, data: { status: ATTEMPT_STATUS.FAILED, responseHttpStatus: result.httpStatus, responseCode: result.code, resolutionStatus: "definitely_rejected", resolvedAt: new Date() } });
    // Definite rejection now allows a safe alternative (section 5.4). The old
    // attempt is terminal (no purchase was created), so the workflow claim can
    // be released for a fresh dispatch cycle.
    await db.fulfilmentClaim.deleteMany({ where: { internalOrderId: order.id } });
    const selection = await selectOrderSupplier(order, { excludeIds: [supplier.id], phase: "fallback" });
    if ("none" in selection) {
      await db.internalOrder.update({ where: { id: order.id }, data: { supplierStatus: SUPPLIER_STATUS.SUPPLIER_FAILED, paymentStatus: PAYMENT_STATUS.REFUND_PENDING } });
      return { resolved: true, note: "Rejected and no alternative eligible; refund pending" };
    }
    const fulfil = await fulfilPaidOrder(order.id);
    return { resolved: fulfil.outcome === "completed" || fulfil.outcome === "processing", note: `Rejected; fallback result: ${fulfil.outcome}` };
  }

  // Still ambiguous after bounded attempts -> manual review (section 5.5).
  if (attempt.attemptNumber >= 3) {
    await db.supplierOrderAttempt.update({ where: { id: attempt.id }, data: { attemptNumber: attempt.attemptNumber + 1 } });
    await db.internalOrder.update({ where: { id: order.id }, data: { supplierStatus: SUPPLIER_STATUS.MANUAL_REVIEW } });
    await db.fulfilmentClaim.updateMany({ where: { internalOrderId: order.id, status: "active" }, data: { status: "resolved", resolvedAt: new Date() } });
    return { resolved: true, note: "Escalated to manual review after attempt limit" };
  }
  await db.supplierOrderAttempt.update({ where: { id: attempt.id }, data: { attemptNumber: attempt.attemptNumber + 1 } });
  return { resolved: false, note: `Still uncertain (${result.code})` };
}

export async function reconcileOutstandingOrders(limit = 20): Promise<{ processed: number; notes: string[] }> {
  const attempts = await db.supplierOrderAttempt.findMany({
    where: { status: { in: [ATTEMPT_STATUS.AMBIGUOUS, ATTEMPT_STATUS.DUPLICATE_PENDING, ATTEMPT_STATUS.SUBMITTED] } },
    orderBy: { submittedAt: "asc" },
    take: limit,
    include: { order: true },
  });
  const notes: string[] = [];
  for (const a of attempts) {
    const r = await reconcileAttempt(a.id);
    notes.push(`${a.order.publicReference}: ${r.note}`);
  }
  return { processed: attempts.length, notes };
}

// ---------------------------------------------------------------- ops jobs (10.3)

export async function healthCheckSupplier(supplierId: string): Promise<string> {
  const supplier = await db.supplier.findUnique({ where: { id: supplierId } });
  if (!supplier) return "unknown";
  const adapter = getAdapterFor(asSupplierRow(supplier));
  try {
    const store = await adapter.getStore();
    const status = store.status === "active" ? "healthy" : "degraded";
    await db.supplier.update({ where: { id: supplierId }, data: { healthStatus: status, lastHealthyAt: new Date() } });
    return status;
  } catch {
    await db.supplier.update({ where: { id: supplierId }, data: { healthStatus: "down" } });
    return "down";
  }
}

export async function snapshotWallet(supplierId: string): Promise<void> {
  const supplier = await db.supplier.findUnique({ where: { id: supplierId } });
  if (!supplier) return;
  const adapter = getAdapterFor(asSupplierRow(supplier));
  const balance = await adapter.getWalletBalance();
  await db.walletSnapshot.create({
    data: {
      supplierId,
      depositMinor: balance.depositMinor,
      earningsAvailableMinor: balance.earningsAvailableMinor,
      earningsPendingMinor: balance.earningsPendingMinor,
    },
  });
}
