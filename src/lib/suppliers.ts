/**
 * DataMart supplier adapters (sections 2.2 - 2.4).
 *
 * One adapter instance per store, isolated credentials, independent rate limiter.
 * The adapter speaks the documented DataMart Store API (Bearer auth,
 * X-Idempotency-Key on POST /orders, 60 requests/minute per key). There is no
 * simulated mode: every call hits the real store configured per supplier row.
 *
 * The browser NEVER talks to these adapters - server-side only (boundary rule, 1.3).
 */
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
  retailPriceMinor?: number;
  isActive?: boolean;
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

// ---------------------------------------------------------------- live adapter

interface RawStoreResponse {
  status?: string;
  data?: { name?: string; status?: string; [k: string]: unknown };
}

interface RawOrderResponse {
  status?: string | number;
  message?: string;
  data?: { reference?: string; orderId?: string; id?: string; transactionId?: string; status?: string; orderStatus?: string; [k: string]: unknown };
}

/** Live DataMart Store API adapter (Bearer auth, documented endpoints, section 2.2). */
function createLiveAdapter(supplier: SupplierRow): DataMartSupplierAdapter {
  const base = env.datamartBaseUrl.replace(/\/$/, "");
  const developerBase = (process.env.DATAMART_DEVELOPER_API_BASE_URL || "https://api.datamartgh.shop/api/developer").replace(/\/$/, "");
  const developerMode = supplier.internalCode === "datamart_simple";
  const key = secretByRef(supplier.apiKeyRef);

  async function call<T>(path: string, init?: RequestInit): Promise<{ httpStatus: number; body: T }> {
    if ((!developerMode && !base) || !key) throw new Error(`Supplier ${supplier.internalCode}: DataMart API base / ${supplier.apiKeyRef} not configured`);
    if (!tryConsumeRate(supplier.id)) {
      const e = new Error("rate_limited") as Error & { code?: string };
      e.code = "rate_limited";
      throw e;
    }
    const headers: Record<string, string> = {
      ...(developerMode ? { "X-API-Key": key } : { Authorization: `Bearer ${key}` }),
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": "DataGHmart/1.0 (+https://dataghmart.vercel.app)",
      ...(init?.headers as Record<string, string> | undefined ?? {}),
    };
    const developerSecret = process.env.DATAMART_DEVELOPER_API_SECRET;
    if (developerMode && developerSecret) headers["X-API-Secret"] = developerSecret;
    const res = await fetch(`${developerMode ? developerBase : base}${path}`, {
      ...init,
      headers,
      signal: AbortSignal.timeout(15000),
    });
    const body = (await res.json().catch(() => ({}))) as T;
    return { httpStatus: res.status, body };
  }

  function mapOutcome(httpStatus: number, body: RawOrderResponse, fallbackReference?: string): SupplierOrderResult {
    const supplierReference = body.data?.reference ?? body.data?.orderId ?? body.data?.id ?? body.data?.transactionId ?? fallbackReference ?? null;
    if (httpStatus >= 200 && httpStatus < 300) {
      return { outcome: "accepted", supplierReference, httpStatus, code: "order_created" };
    }
    const code = String(body.message ?? httpStatus);
    if (httpStatus === 429) return { outcome: "ambiguous", supplierReference: null, httpStatus, code: "rate_limited" };
    if (httpStatus === 409 || code.includes("duplicate")) {
      return { outcome: "duplicate_pending", supplierReference, httpStatus, code: "duplicate_pending" };
    }
    // 4xx business errors (insufficient balance, invalid key...) are definite;
    // 5xx / network failures are ambiguous and must be reconciled (section 5.4).
    if (httpStatus >= 400 && httpStatus < 500) {
      return { outcome: "definitely_rejected", supplierReference: null, httpStatus, code };
    }
    return { outcome: "ambiguous", supplierReference: null, httpStatus, code };
  }

  return {
    async getStore() {
      const { httpStatus, body } = await call<RawStoreResponse>(developerMode ? "/balance" : "/api/store/v1/store");
      const status = (body.data?.status as string) ?? (httpStatus === 200 ? "active" : "inactive");
      return { status: status === "active" ? "active" : "inactive", name: body.data?.name ?? supplier.displayName };
    },

    async getWalletBalance() {
      const { body } = await call<RawOrderResponse>(developerMode ? "/balance" : "/api/store/v1/wallet/balance");
      const d = (body.data ?? body) as unknown as Record<string, unknown>;
      const rawDeposit = d.deposit ?? d.balance ?? d.available ?? d.wallet_balance;
      const deposit = Number(rawDeposit);
      if (rawDeposit === undefined || rawDeposit === null || !Number.isFinite(deposit) || deposit < 0) {
        throw new Error("DataMart wallet response did not contain a valid deposit balance");
      }
      const earningsAvailable = Number(d.earnings_available ?? d.earningsAvailable ?? 0);
      const earningsPending = Number(d.earnings_pending ?? d.earningsPending ?? 0);
      return {
        depositMinor: Math.round(deposit * 100),
        earningsAvailableMinor: Math.round(earningsAvailable * 100),
        earningsPendingMinor: Math.round(earningsPending * 100),
      };
    },

    async getCatalogue() {
      const meta = supplier.meta ? (JSON.parse(supplier.meta) as { checkoutProvider?: string; publicApiBase?: string; storeSlug?: string }) : {};
      if (meta.checkoutProvider === "current_store") {
        const publicBase = (meta.publicApiBase ?? "https://api.datamartgh.shop/api/v1").replace(/\/$/, "");
        const storeSlug = meta.storeSlug ?? "brivian-ltd";
        const response = await fetch(`${publicBase}/agent-stores/stores/${encodeURIComponent(storeSlug)}/products`, {
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(15000),
        });
        const body = (await response.json().catch(() => ({}))) as { data?: { products?: Array<Record<string, unknown>> } };
        if (!response.ok) throw new Error(`Current DataGHmart catalogue request failed with HTTP ${response.status}`);
        const list = Array.isArray(body.data?.products) ? body.data.products : [];
        return list.map((p) => {
          const networkUp = String(p.network ?? "").toUpperCase();
          const canonical = Object.entries(UPSTREAM_NETWORK).find(([, up]) => up === networkUp)?.[0] ?? networkUp;
          const ownerConfirmedAtStock = networkUp === "AT_PREMIUM" && p.isActive === true;
          return {
            upstreamProductId: String(p._id ?? p.id ?? ""),
            canonicalSku: `${canonical}-${Number(p.capacity ?? p.capacity_gb ?? 0)}GB`,
            network: networkUp,
            capacityGb: Number(p.capacity ?? p.capacity_gb ?? 0),
            costMinor: Math.round(Number(p.basePrice ?? p.price ?? p.cost ?? 0) * 100),
            retailPriceMinor: Math.round(Number(p.sellingPrice ?? p.guestSellingPrice ?? 0) * 100),
            isActive: p.isActive !== false,
            availability: p.isActive === false || (!ownerConfirmedAtStock && p.inStock === false) ? "unavailable" : "available",
          } as SupplierProduct;
        });
      }
      const { body } = await call<RawOrderResponse>("/api/store/v1/products");
      const list = (Array.isArray(body.data) ? body.data : []) as Array<Record<string, unknown>>;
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
          isActive: p.isActive !== false,
          availability: (p.available === false ? "unavailable" : "available") as "available" | "unavailable",
        };
      });
    },

    async placeOrder(input, idempotencyKey) {
      if (developerMode) {
        const phoneNumber = input.recipient.startsWith("+233") ? `0${input.recipient.slice(4)}` : input.recipient;
        const { httpStatus, body } = await call<RawOrderResponse>("/purchase", {
          method: "POST",
          headers: { "X-Idempotency-Key": idempotencyKey },
          body: JSON.stringify({
            phoneNumber,
            network: input.network,
            capacity: String(input.capacityGb),
            gateway: "wallet",
            ref: idempotencyKey,
          }),
        });
        // The same client reference is sent in the purchase body, so preserve
        // it as the lookup key if DataMart omits a separate order identifier.
        return mapOutcome(httpStatus, body, idempotencyKey);
      }
      const { httpStatus, body } = await call<RawOrderResponse>("/api/store/v1/orders", {
        method: "POST",
        headers: { "X-Idempotency-Key": idempotencyKey },
        body: JSON.stringify({
          network: input.network,
          capacity: input.capacityGb,
          phone: input.recipient,
        }),
      });
        return mapOutcome(httpStatus, body);
    },

    async getOrder(supplierReference) {
      if (developerMode) {
        const { httpStatus, body } = await call<RawOrderResponse>(`/order-status/${encodeURIComponent(supplierReference)}`);
        const status = String(body.data?.orderStatus ?? body.data?.status ?? "").toLowerCase();
        if (status === "completed" || status === "delivered") return { outcome: "accepted", supplierReference, httpStatus, code: "order_completed" };
        if (status === "failed" || status === "refunded" || status === "cancelled") return { outcome: "definitely_rejected", supplierReference, httpStatus, code: status };
        if (httpStatus < 200 || httpStatus >= 300) return { outcome: "ambiguous", supplierReference, httpStatus, code: `order_status_http_${httpStatus}` };
        return { outcome: "accepted", supplierReference, httpStatus, code: "order_processing" };
      }
      const { httpStatus, body } = await call<RawOrderResponse>(
        `/api/store/v1/orders/${encodeURIComponent(supplierReference)}`
      );
      const status = String(body.data?.status ?? "").toLowerCase();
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
      return { exists: httpStatus === 200, name: body.data ? String((body.data as Record<string, unknown>).name ?? "") : undefined };
    },
  };
}

/** Adapter for a supplier row - always the real DataMart Store API. */
export function getAdapterFor(supplier: SupplierRow): DataMartSupplierAdapter {
  return createLiveAdapter(supplier);
}
