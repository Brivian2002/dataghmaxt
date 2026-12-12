/**
 * DataMart supplier adapters (sections 2.2 - 2.4).
 *
 * One adapter instance per store, isolated credentials, independent rate limiter.
 * The live adapter speaks the documented Store API (Bearer auth, X-Idempotency-Key
 * on POST /orders, 60 requests/minute per key). The simulator provides
 * deterministic store behaviour for sandbox/preview without real credentials.
 *
 * The browser NEVER talks to these adapters - server-side only (boundary rule, 1.3).
 */
import { randomInt } from "node:crypto";
import { db } from "@/lib/db";
import { env, secretByRef } from "@/lib/env";
import { UPSTREAM_NETWORK } from "@/lib/phone";

export const RATE_LIMIT_PER_MINUTE = 60;
/** Conservative budget: reserve capacity for dispatch + reconciliation (section 10.3). */
export const RATE_LIMIT_BUDGET_PER_MINUTE = 36;

export interface StoreProfile {
  status: "active" | "inactive" | "unknown";
  name: string;
  raw?: Record<string, unknown>;
}

export interface WalletBalance {
  depositMinor: number;
  earningsAvailableMinor: number;
  earningsPendingMinor: number;
}

export interface SupplierProduct {
  upstreamProductId: string;
  canonicalSku: string;
  network: string; // upstream value: YELLO | TELECEL | AT_PREMIUM
  capacityGb: number;
  costMinor: number;
  availability: "available" | "unavailable";
}

export interface SupplierOrderInput {
  recipient: string;
  network: string; // upstream code
  capacityGb: number;
  costMinor: number;
}

export type SupplierOutcome = "accepted" | "definitely_rejected" | "ambiguous" | "duplicate_pending";

export interface SupplierOrderResult {
  outcome: SupplierOutcome;
  supplierReference: string | null;
  httpStatus: number | null;
  code: string | null;
  message?: string;
}

export interface DataMartSupplierAdapter {
  mode: "simulator" | "live";
  getStore(): Promise<StoreProfile>;
  getWalletBalance(): Promise<WalletBalance>;
  getCatalogue(): Promise<SupplierProduct[]>;
  placeOrder(input: SupplierOrderInput, idempotencyKey: string): Promise<SupplierOrderResult>;
  getOrder(supplierReference: string): Promise<SupplierOrderResult>;
  getCustomer(phone: string): Promise<{ exists: boolean; name?: string }>;
}

export type SupplierRow = {
  id: string;
  internalCode: string;
  displayName: string;
  storeType: string;
  enabled: boolean;
  apiKeyRef: string;
  meta: string | null;
  healthStatus?: string;
  lastHealthyAt?: Date | null;
  priority?: number;
  weight?: number;
};

// ---------------------------------------------------------------- rate limiter

interface Bucket {
  tokens: number;
  updatedAt: number;
}

const buckets = new Map<string, Bucket>();

/**
 * Token bucket per store key (60/min documented limit). Returns true when a
 * request may proceed. In-memory per instance; production should persist this
 * state or run single-instance dispatch (documented in README).
 */
export function tryConsumeRate(key: string): boolean {
  const now = Date.now();
  const bucket = buckets.get(key) ?? { tokens: RATE_LIMIT_BUDGET_PER_MINUTE, updatedAt: now };
  const refill = ((now - bucket.updatedAt) / 60000) * RATE_LIMIT_BUDGET_PER_MINUTE;
  bucket.tokens = Math.min(RATE_LIMIT_BUDGET_PER_MINUTE, bucket.tokens + refill);
  bucket.updatedAt = now;
  if (bucket.tokens < 1) {
    buckets.set(key, bucket);
    return false;
  }
  bucket.tokens -= 1;
  buckets.set(key, bucket);
  return true;
}

/** Non-consuming availability check used during per-order eligibility (section 4.5). */
export function peekRate(key: string): boolean {
  const now = Date.now();
  const bucket = buckets.get(key) ?? { tokens: RATE_LIMIT_BUDGET_PER_MINUTE, updatedAt: now };
  const refill = ((now - bucket.updatedAt) / 60000) * RATE_LIMIT_BUDGET_PER_MINUTE;
  return Math.min(RATE_LIMIT_BUDGET_PER_MINUTE, bucket.tokens + refill) >= 1;
}

// ---------------------------------------------------------------- simulator

interface SimConfig {
  depositMinor: number;
  earningsAvailableMinor: number;
  earningsPendingMinor: number;
  failureRatePct: number;
  timeoutRatePct: number;
  latencyMs: number;
}

function readSimConfig(supplier: SupplierRow): SimConfig {
  try {
    const parsed = JSON.parse(supplier.meta ?? "{}") as Partial<SimConfig>;
    return {
      depositMinor: parsed.depositMinor ?? 0,
      earningsAvailableMinor: parsed.earningsAvailableMinor ?? 0,
      earningsPendingMinor: parsed.earningsPendingMinor ?? 0,
      failureRatePct: parsed.failureRatePct ?? 0,
      timeoutRatePct: parsed.timeoutRatePct ?? 0,
      latencyMs: parsed.latencyMs ?? 300,
    };
  } catch {
    return {
      depositMinor: 0,
      earningsAvailableMinor: 0,
      earningsPendingMinor: 0,
      failureRatePct: 0,
      timeoutRatePct: 0,
      latencyMs: 300,
    };
  }
}

async function writeSimConfig(supplierId: string, cfg: SimConfig): Promise<void> {
  await db.supplier.update({ where: { id: supplierId }, data: { meta: JSON.stringify(cfg) } });
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Deterministic simulator adapter - same idempotency key always replays the same result. */
function createSimulatorAdapter(supplier: SupplierRow): DataMartSupplierAdapter {
  return {
    mode: "simulator",

    async getStore() {
      const row = await db.supplier.findUnique({ where: { id: supplier.id } });
      return { status: row?.enabled ? "active" : "inactive", name: supplier.displayName };
    },

    async getWalletBalance() {
      const cfg = readSimConfig(supplier);
      return {
        depositMinor: cfg.depositMinor,
        earningsAvailableMinor: cfg.earningsAvailableMinor,
        earningsPendingMinor: cfg.earningsPendingMinor,
      };
    },

    async getCatalogue() {
      const rows = await db.supplierCatalogueProduct.findMany({
        where: { supplierId: supplier.id },
        orderBy: { canonicalSku: "asc" },
      });
      return rows.map((r) => ({
        upstreamProductId: r.upstreamProductId,
        canonicalSku: r.canonicalSku,
        network: r.network,
        capacityGb: r.capacityGb,
        costMinor: r.supplierCostMinor,
        availability: r.availability as "available" | "unavailable",
      }));
    },

    async placeOrder(input, idempotencyKey) {
      const cfg = readSimConfig(supplier);
      await sleep(Math.min(cfg.latencyMs, 900));

      // Deterministic replay: the same key always maps to the same reference.
      const supplierReference = `SIM-${supplier.internalCode === "datamart_simple" ? "S" : "F"}-${idempotencyKey.replace(/-/g, "").slice(0, 10).toUpperCase()}`;

      // Insufficient deposit is a DEFINITE rejection (section 5.4).
      if (cfg.depositMinor < input.costMinor) {
        return {
          outcome: "definitely_rejected",
          supplierReference: null,
          httpStatus: 422,
          code: "insufficient_balance",
          message: "Store deposit cannot cover base cost.",
        };
      }

      const roll = randomInt(0, 100);
      if (roll < cfg.timeoutRatePct) {
        // Connection lost after POST - ambiguous, must be reconciled (section 5.4).
        return { outcome: "ambiguous", supplierReference: null, httpStatus: null, code: "connection_lost", message: "Timeout after POST; outcome unknown." };
      }
      if (roll < cfg.timeoutRatePct + cfg.failureRatePct) {
        return { outcome: "definitely_rejected", supplierReference: null, httpStatus: 503, code: "backend_unavailable", message: "Supplier backend unavailable." };
      }

      // Accepted: debit the simulated deposit so wallet snapshots stay honest.
      cfg.depositMinor -= input.costMinor;
      cfg.earningsPendingMinor += Math.round(input.costMinor * 0.02);
      await writeSimConfig(supplier.id, cfg);
      return { outcome: "accepted", supplierReference, httpStatus: 201, code: "order_created" };
    },

    async getOrder(supplierReference) {
      const cfg = readSimConfig(supplier);
      await sleep(150);
      // Simulated store: accepted orders are deliverable; report completed when polled.
      return {
        outcome: supplierReference.startsWith("SIM-") ? "accepted" : "ambiguous",
        supplierReference,
        httpStatus: 200,
        code: "order_completed",
        message: "Simulated delivery confirmed on poll.",
      };
    },

    async getCustomer(phone) {
      await sleep(100);
      return { exists: false };
    },
  };
}

// ---------------------------------------------------------------- live adapter

interface RawStoreResponse {
  status?: string;
  data?: { name?: string; status?: string; [k: string]: unknown };
}

interface RawOrderResponse {
  status?: string;
  code?: string;
  message?: string;
  data?: { reference?: string; status?: string; [k: string]: unknown } | Array<Record<string, unknown>>;
}

interface RawWalletResponse {
  status?: string;
  data?: {
    deposit?: { balance?: number; currency?: string };
    earnings?: { availableBalance?: number; pendingBalance?: number; currency?: string };
  };
}

function responseObject(body: RawOrderResponse): { reference?: string; status?: string; [k: string]: unknown } | undefined {
  return body.data && !Array.isArray(body.data) ? body.data : undefined;
}

/** Live DataMart Store API adapter (Bearer auth, documented endpoints, section 2.2). */
function createLiveAdapter(supplier: SupplierRow): DataMartSupplierAdapter {
  const base = env.datamartBaseUrl.replace(/\/$/, "");
  const key = secretByRef(supplier.apiKeyRef);

  async function call<T>(path: string, init?: RequestInit): Promise<{ httpStatus: number; body: T }> {
    if (!base || !key) throw new Error(`Supplier ${supplier.internalCode}: DATAMART_API_BASE_URL / ${supplier.apiKeyRef} not configured`);
    if (!tryConsumeRate(supplier.id)) {
      const e = new Error("rate_limited") as Error & { code?: string };
      e.code = "rate_limited";
      throw e;
    }
    const res = await fetch(`${base}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
      signal: AbortSignal.timeout(15000),
    });
    const body = (await res.json().catch(() => ({}))) as T;
    return { httpStatus: res.status, body };
  }

  function mapOutcome(httpStatus: number, body: RawOrderResponse): SupplierOrderResult {
    const code = String(body.code ?? body.message ?? httpStatus);
    const data = responseObject(body);
    if (httpStatus >= 200 && httpStatus < 300 && body.status === "success") {
      return { outcome: "accepted", supplierReference: data?.reference ?? null, httpStatus, code: "order_created" };
    }
    if (httpStatus === 429 || body.code === "RATE_LIMIT_EXCEEDED") return { outcome: "ambiguous", supplierReference: null, httpStatus, code: "rate_limited" };
    if (httpStatus === 409 || body.code === "DUPLICATE_PENDING" || code.toLowerCase().includes("duplicate")) {
      return { outcome: "duplicate_pending", supplierReference: data?.reference ?? null, httpStatus, code: "duplicate_pending" };
    }
    // 4xx business errors (insufficient balance, invalid key...) are definite;
    // 5xx / network failures are ambiguous and must be reconciled (section 5.4).
    if (httpStatus >= 400 && httpStatus < 500) {
      return { outcome: "definitely_rejected", supplierReference: null, httpStatus, code };
    }
    return { outcome: "ambiguous", supplierReference: null, httpStatus, code };
  }

  return {
    mode: "live",

    async getStore() {
      const { httpStatus, body } = await call<RawStoreResponse>("/api/store/v1/store");
      if (httpStatus < 200 || httpStatus >= 300 || body.status !== "success") {
        throw new Error(`Supplier ${supplier.internalCode}: store profile request failed (${httpStatus})`);
      }
      const status = (body.data?.status as string) ?? (httpStatus === 200 ? "active" : "inactive");
      const isOpen = body.data?.isOpen !== false;
      return { status: status === "active" && isOpen ? "active" : "inactive", name: body.data?.name ?? supplier.displayName };
    },

    async getWalletBalance() {
      const { httpStatus, body } = await call<RawWalletResponse>("/api/store/v1/wallet/balance");
      if (httpStatus < 200 || httpStatus >= 300 || body.status !== "success") {
        throw new Error(`Supplier ${supplier.internalCode}: wallet balance request failed (${httpStatus})`);
      }
      const deposit = Number(body.data?.deposit?.balance ?? 0);
      const earningsAvailable = Number(body.data?.earnings?.availableBalance ?? 0);
      const earningsPending = Number(body.data?.earnings?.pendingBalance ?? 0);
      return {
        depositMinor: Math.round(deposit * 100),
        earningsAvailableMinor: Math.round(earningsAvailable * 100),
        earningsPendingMinor: Math.round(earningsPending * 100),
      };
    },

    async getCatalogue() {
      const { httpStatus, body } = await call<RawOrderResponse>("/api/store/v1/products");
      if (httpStatus < 200 || httpStatus >= 300 || body.status !== "success" || !Array.isArray(body.data)) {
        throw new Error(`Supplier ${supplier.internalCode}: product catalogue request failed (${httpStatus})`);
      }
      const list = body.data;
      return list.map((p) => {
        const networkUp = String(p.network ?? "").toUpperCase();
        const canonical =
          Object.entries(UPSTREAM_NETWORK).find(([, up]) => up === networkUp)?.[0] ?? networkUp;
        return {
          upstreamProductId: String(p.id ?? p.product_id ?? ""),
          canonicalSku: `${canonical}-${Number(p.capacity ?? p.capacity_gb ?? 0)}GB`,
          network: networkUp,
          capacityGb: Number(p.capacity ?? p.capacity_gb ?? 0),
          costMinor: Math.round(Number(p.price ?? p.cost ?? 0) * 100),
          availability: (p.available === false ? "unavailable" : "available") as "available" | "unavailable",
        };
      });
    },

    async placeOrder(input, idempotencyKey) {
      const { httpStatus, body } = await call<RawOrderResponse>("/api/store/v1/orders", {
        method: "POST",
        headers: { "X-Idempotency-Key": idempotencyKey },
        body: JSON.stringify({
          network: input.network,
          capacity: input.capacityGb,
          phoneNumber: input.recipient,
        }),
      });
      return mapOutcome(httpStatus, body);
    },

    async getOrder(supplierReference) {
      const { httpStatus, body } = await call<RawOrderResponse>(
        `/api/store/v1/orders/${encodeURIComponent(supplierReference)}`
      );
      const status = String(responseObject(body)?.status ?? "").toLowerCase();
      if (status === "completed" || status === "delivered") {
        return { outcome: "accepted", supplierReference, httpStatus, code: "order_completed" };
      }
      if (status === "failed" || status === "refunded") {
        return { outcome: "definitely_rejected", supplierReference, httpStatus, code: status };
      }
      return { outcome: "accepted", supplierReference, httpStatus, code: "order_processing" };
    },

    async getCustomer(phone) {
      const { httpStatus, body } = await call<RawOrderResponse>(
        `/api/store/v1/customers/${encodeURIComponent(phone)}`
      );
      const data = responseObject(body);
      return { exists: httpStatus === 200, name: data ? String(data.name ?? "") : undefined };
    },
  };
}

export function getAdapterFor(supplier: SupplierRow): DataMartSupplierAdapter {
  if (env.supplierMode === "live") return createLiveAdapter(supplier);
  if (process.env.NODE_ENV === "production") {
    throw new Error("Simulator supplier mode is disabled in production; set SUPPLIER_MODE=live");
  }
  return createSimulatorAdapter(supplier);
}
