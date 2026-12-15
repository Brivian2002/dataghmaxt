/**
 * DataMart Developer API client - official documented endpoints only
 * (source: https://www.datamartgh.shop/api-doc, DataMart Developer API v2).
 *
 * Base: https://api.datamartgh.shop/api/developer   auth: X-API-Key header
 * Result checkers: https://api.datamartgh.shop/api/checkers (same key)
 *
 * Documented endpoints used here:
 *  POST /purchase              {phoneNumber, network, capacity, gateway:"wallet", ref}
 *  POST /bulk-purchase         {orders:[{phoneNumber, network, capacity}]}
 *  GET  /order-status/:reference
 *  POST /cancel-order          {reference}
 *  GET  /delivery-tracker
 *  GET  /data-packages?network=YELLO
 *  POST /mashup/purchase       {phoneNumber, comboCost, ref}
 *  GET  /mashup/packages
 *  GET  /balance
 *  GET  /transactions?page=&limit=
 *  GET  /usage/stats
 *  POST /webhook/configure  GET /webhook/status  DELETE /webhook
 *  POST /v1/withdrawals     GET /v1/withdrawals     GET /v1/withdrawals/meta/limits
 *  GET  /api/checkers/products           POST /api/checkers/purchase {checkerType, phoneNumber, ref}
 *  POST /api/checkers/bulk-purchase    GET  /api/checkers/order-status/:reference
 *  GET  /api/checkers/purchase-history GET  /api/checkers/balance
 *
 * Order status values (documented): pending | waiting | processing |
 * completed | failed | refunded | cancelled.
 *
 * The API key NEVER leaves the server. When the key is not configured the
 * client returns ok:false with code "dev_api_not_configured" - callers must
 * degrade honestly instead of showing invented data.
 */
import { secretByRef } from "@/lib/env";

export const DEVELOPER_BASE =
  (process.env.DATAMART_DEVELOPER_API_BASE_URL || "https://api.datamartgh.shop/api/developer").replace(/\/$/, "");
export const CHECKERS_BASE =
  (process.env.DATAMART_CHECKERS_API_BASE_URL || "https://api.datamartgh.shop/api/checkers").replace(/\/$/, "");
export const UPSTREAM_USER_AGENT = "DataGHmart/1.0 (+https://dataghmart.vercel.app)";

/** Documented upstream order status values (Order Status section). */
export const UPSTREAM_ORDER_STATUSES = [
  "pending",
  "waiting",
  "processing",
  "completed",
  "failed",
  "refunded",
  "cancelled",
] as const;
export type UpstreamOrderStatus = (typeof UPSTREAM_ORDER_STATUSES)[number];

export interface DmResult<T = Record<string, unknown>> {
  ok: boolean;
  httpStatus: number | null;
  code: string | null;
  message: string | null;
  data: T | null;
}

function apiKeyRef(keyRef?: string | null): string {
  const key = (keyRef ? secretByRef(keyRef) : "") || process.env.DATAMART_DEVELOPER_API_KEY || "";
  return key;
}

function apiSecret(): string {
  return process.env.DATAMART_DEVELOPER_API_SECRET || "";
}

/** +233XXXXXXXXX -> 0XXXXXXXXX (the documented request phone format). */
export function localPhone(canonical: string): string {
  return canonical.startsWith("+233") ? `0${canonical.slice(4)}` : canonical;
}

async function call<T>(base: string, path: string, init?: RequestInit & { key?: string }): Promise<DmResult<T>> {
  const key = init?.key ?? apiKeyRef();
  if (!key) {
    return { ok: false, httpStatus: null, code: "dev_api_not_configured", message: "DataMart developer API key is not configured", data: null };
  }
  try {
    const headers: Record<string, string> = {
      "X-API-Key": key,
      Accept: "application/json",
      "Content-Type": "application/json",
      "User-Agent": UPSTREAM_USER_AGENT,
    };
    const secret = apiSecret();
    if (secret) headers["X-API-Secret"] = secret;
    const res = await fetch(`${base}${path}`, {
      ...init,
      headers: { ...headers, ...(typeof init?.headers === "object" && init.headers ? (init.headers as Record<string, string>) : {}) },
      signal: AbortSignal.timeout(15000),
    });
    const body = (await res.json().catch(() => ({}))) as { status?: string; message?: string; data?: T };
    const okFlag = res.ok && (body.status === "success" || (body as { success?: boolean }).success === true);
    return {
      ok: okFlag,
      httpStatus: res.status,
      code: okFlag ? null : body.message ? String(body.message) : `http_${res.status}`,
      message: body.message ?? null,
      data: okFlag ? (body.data ?? (body as unknown as T)) : null,
    };
  } catch (e) {
    return {
      ok: false,
      httpStatus: null,
      code: "network_error",
      message: e instanceof Error ? e.message : String(e),
      data: null,
    };
  }
}

// ---------------------------------------------------------- purchases

/** POST /purchase - single data order debited from the developer wallet. */
export function developerPurchase(input: {
  phoneNumber: string; // local 0XXXXXXXXX
  network: string; // YELLO | TELECEL | AT_PREMIUM
  capacity: string | number; // GB, as documented (string)
  ref?: string;
}) {
  return call("", "/purchase", {
    method: "POST",
    body: JSON.stringify({ ...input, gateway: "wallet", capacity: String(input.capacity) }),
  });
}

/** POST /bulk-purchase - batch orders; per-order results are independent. */
export function developerBulkPurchase(orders: Array<{ phoneNumber: string; network: string; capacity: string | number }>) {
  return call("", "/bulk-purchase", {
    method: "POST",
    body: JSON.stringify({ orders: orders.map((o) => ({ ...o, capacity: String(o.capacity) })) }),
  });
}

/**
 * POST /mashup/purchase - MTN MashUp combo.
 * "Send the package you want, not a price" - comboCost identifies the package
 * from the live mashup catalogue; the chargeable price is recomputed
 * server-side by DataMart. ref is optional but must be unique when sent.
 */
export function developerMashupPurchase(input: { phoneNumber: string; comboCost: number; ref?: string }) {
  return call("", "/mashup/purchase", { method: "POST", body: JSON.stringify(input) });
}

/** GET /mashup/packages - live MashUp catalogue for the developer account. */
export function developerMashupPackages() {
  return call("", "/mashup/packages");
}

// ---------------------------------------------------------- status & tracking

export interface UpstreamOrderStatusData {
  orderId?: string;
  reference?: string;
  phoneNumber?: string;
  network?: string;
  capacity?: number | string;
  price?: number;
  orderStatus?: string;
  processingMethod?: string;
  createdAt?: string;
  updatedAt?: string;
  mb?: number;
  comboCost?: number;
  title?: string;
}

/** GET /order-status/:reference - authoritative upstream delivery status. */
export function developerOrderStatus(reference: string) {
  return call<UpstreamOrderStatusData>("", `/order-status/${encodeURIComponent(reference)}`);
}

/** POST /cancel-order - refundable while status is pending or waiting. */
export function developerCancelOrder(reference: string) {
  return call("", "/cancel-order", { method: "POST", body: JSON.stringify({ reference }) });
}

/** GET /delivery-tracker - delivery scanner stats and per-order batches. */
export function developerDeliveryTracker() {
  return call("", "/delivery-tracker");
}

/** GET /data-packages?network= - packages with developer-account pricing. */
export function developerDataPackages(network?: string) {
  const q = network ? `?network=${encodeURIComponent(network)}` : "";
  return call("", `/data-packages${q}`);
}

// ---------------------------------------------------------- wallet & finance

/** GET /balance - developer wallet balance (deposit available upfront). */
export function developerBalance() {
  return call("", "/balance");
}

/** GET /transactions?page=&limit= - paginated wallet transaction history. */
export function developerTransactions(page = 1, limit = 20) {
  return call("", `/transactions?page=${page}&limit=${limit}`);
}

/** GET /v1/withdrawals/meta/limits - documented withdrawal constraints. */
export function withdrawalLimits() {
  return call("", "/v1/withdrawals/meta/limits");
}

/** POST /v1/withdrawals - request a withdrawal to MoMo or bank. */
export function createWithdrawal(input: Record<string, unknown>) {
  return call("", "/v1/withdrawals", { method: "POST", body: JSON.stringify(input) });
}

/** GET /v1/withdrawals - withdrawal request history. */
export function listWithdrawals() {
  return call("", "/v1/withdrawals");
}

// ---------------------------------------------------------- result checkers

/** GET /api/checkers/products - available checker types and prices. */
export function checkersProducts() {
  return call("", "/products");
}

/** POST /api/checkers/purchase - buy one result checker card. */
export function checkersPurchase(input: {
  checkerType: string; // WAEC | BECE (documented)
  phoneNumber: string;
  ref?: string;
  webhookUrl?: string;
  skipSms?: boolean;
}) {
  return call("", "/purchase", { method: "POST", body: JSON.stringify(input) });
}

/** GET /api/checkers/order-status/:reference. */
export function checkersOrderStatus(reference: string) {
  return call("", `/order-status/${encodeURIComponent(reference)}`);
}

/** GET /api/checkers/purchase-history?page=&limit=. */
export function checkersPurchaseHistory(page = 1, limit = 20) {
  return call("", `/purchase-history?page=${page}&limit=${limit}`);
}

/** GET /api/checkers/balance. */
export function checkersBalance() {
  return call("", "/balance");
}
