/**
 * DataMart Developer API client - official documented endpoints only
 * (source: DataMart Developer API docs, base https://api.datamartgh.shop/api/developer).
 *
 * Documented endpoints used here:
 *  POST /purchase              {phoneNumber, network, capacity, gateway:"wallet", ref}
 *  POST /bulk-purchase         {orders:[{phoneNumber, network, capacity, ref}]}  (max 50)
 *  GET  /order-status/:reference
 *  POST /cancel-order          {reference}
 *  GET  /delivery-tracker
 *  GET  /data-packages?network=YELLO
 *  POST /mashup/purchase       {phoneNumber, comboCost, ref}
 *  GET  /mashup/packages
 *  POST /verify-number         {phoneNumber}      (2 checks/min per key)
 *  POST /verify-number/bulk    {numbers:[...]}    (up to 100, 10 req/min)
 *  GET  /balance
 *  GET  /transactions?page=&limit=
 *  POST /v1/withdrawals        (HMAC-signed; X-Idempotency-Key required)
 *  GET  /v1/withdrawals/:reference
 *  GET  /v1/withdrawals?status=&from=&to=
 *  GET  /v1/withdrawals/meta/limits
 *  GET  /api/checkers/products            POST /api/checkers/purchase
 *  POST /api/checkers/bulk-purchase {checkerType, phoneNumber, quantity 1-20}
 *  GET  /api/checkers/order-status/:reference
 *  GET  /api/checkers/purchase-history    GET  /api/checkers/balance
 *  POST /api/checkers/validate-reference {reference}
 *
 * Keys: the SIMPLE and FULL store keys are the SAME developer API - all
 * configured keys join one rotation pool so the aggregate rate budget scales
 * with each extra key. On 429 the call automatically retries once on the next
 * key in the pool.
 *
 * Keys NEVER leave the server. Without a key the client returns ok:false with
 * code "dev_api_not_configured" - callers must degrade honestly.
 */
import { createHmac, randomUUID } from "node:crypto";
import { developerKeyPool, secretByRef } from "@/lib/env";
import { DATAMART_WITHDRAWAL_WINDOW_LABEL, isDataMartWithdrawalWindowOpen } from "@/lib/datamart-withdrawal-window";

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

// ---------------------------------------------------------------- key rotation

let keyCursor = 0;

/** Round-robin over every configured developer key (SIMPLE + FULL = one API). */
function nextKey(): string {
  const pool = developerKeyPool();
  if (pool.length === 0) return "";
  const key = pool[keyCursor % pool.length];
  keyCursor = (keyCursor + 1) % pool.length;
  return key;
}

function apiSecret(): string {
  return process.env.DATAMART_DEVELOPER_API_SECRET || "";
}

/** +233XXXXXXXXX -> 0XXXXXXXXX (the documented request phone format). */
export function localPhone(canonical: string): string {
  return canonical.startsWith("+233") ? `0${canonical.slice(4)}` : canonical;
}

async function call<T>(
  base: string,
  path: string,
  init?: RequestInit & { key?: string; idempotencyKey?: string }
): Promise<DmResult<T>> {
  const pool = developerKeyPool();
  const first = init?.key ?? nextKey();
  if (!first) {
    return { ok: false, httpStatus: null, code: "dev_api_not_configured", message: "DataMart developer API key is not configured", data: null };
  }
  const attempt = async (key: string): Promise<DmResult<T>> => {
    try {
      const headers: Record<string, string> = {
        "X-API-Key": key,
        Accept: "application/json",
        "Content-Type": "application/json",
        "User-Agent": UPSTREAM_USER_AGENT,
      };
      const secret = apiSecret();
      if (secret) headers["X-API-Secret"] = secret;
      if (init?.idempotencyKey) headers["X-Idempotency-Key"] = init.idempotencyKey;
      // Developer calls pass base "" - default to the documented developer base.
      // (A bare "/purchase" relative fetch throws in Node: the previous
      // behaviour silently failed every developer-API dispatch.)
      const res = await fetch(`${base || DEVELOPER_BASE}${path}`, {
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
  };

  const result = await attempt(first);
  // Rate limited and another key is available -> shift the cursor and retry once.
  if (!result.ok && result.httpStatus === 429 && pool.length > 1 && !init?.key) {
    return attempt(nextKey());
  }
  return result;
}

// ---------------------------------------------------------------- purchases

/** POST /purchase - single data order debited from the developer wallet. */
export function developerPurchase(input: {
  phoneNumber: string; // local 0XXXXXXXXX
  network: string; // YELLO | TELECEL | AT_PREMIUM
  capacity: string | number; // GB, as documented (string)
  ref?: string;
}) {
  return call("", "/purchase", {
    method: "POST",
    idempotencyKey: randomUUID(),
    body: JSON.stringify({ ...input, gateway: "wallet", capacity: String(input.capacity) }),
  });
}

/** POST /bulk-purchase - one idempotency key for the WHOLE batch (docs). */
export function developerBulkPurchase(orders: Array<{ phoneNumber: string; network: string; capacity: string | number; ref?: string }>) {
  return call("", "/bulk-purchase", {
    method: "POST",
    idempotencyKey: randomUUID(),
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

// ---------------------------------------------------------------- number checks

export interface VerifyNumberResult {
  phoneNumber?: string;
  network?: string;
  servable?: boolean;
  recommendation?: string; // sell_any | activate_first
  message?: string;
  cached?: boolean;
}

/** POST /verify-number - pre-check before selling (NOT an order, non-charging). */
export function developerVerifyNumber(phoneNumber: string) {
  return call<VerifyNumberResult>("", "/verify-number", { method: "POST", body: JSON.stringify({ phoneNumber }) });
}

/** POST /verify-number/bulk - up to 100 numbers per request (non-charging). */
export function developerVerifyNumberBulk(numbers: Array<string | Record<string, unknown>>) {
  return call("", "/verify-number/bulk", { method: "POST", body: JSON.stringify({ numbers }) });
}

// ---------------------------------------------------------------- status & tracking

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

// ---------------------------------------------------------------- wallet & finance

/** GET /balance - developer wallet balance (deposit available upfront). */
export function developerBalance() {
  return call("", "/balance");
}

/** GET /transactions?page=&limit= - paginated wallet transaction history. */
export function developerTransactions(page = 1, limit = 20) {
  return call("", `/transactions?page=${page}&limit=${limit}`);
}

// ---------------------------------------------------------------- withdrawal API (HMAC)

const WITHDRAWAL_PATH = "/api/developer/v1/withdrawals";
export const WITHDRAWAL_BASE = "https://api.datamartgh.shop";

/**
 * HMAC-SHA256 hex digest of "{ts}.{method}.{path}.{rawBody}" with the
 * withdrawal signing secret (X-Signature + X-Timestamp headers), exactly as
 * documented. Millisecond timestamp must be within 5 minutes of server time.
 */
function withdrawalSignature(timestamp: string, method: string, path: string, rawBody: string): string | null {
  const secret = process.env.DATAMART_WITHDRAWAL_SIGNING_SECRET ?? "";
  if (!secret) return null;
  return createHmac("sha256", secret).update(`${timestamp}.${method}.${path}.${rawBody}`, "utf8").digest("hex");
}

/** POST /v1/withdrawals - MoMo payout from the developer wallet (fee ~2% on top). */
export function createWithdrawal(input: {
  amount: number; // GHS, min 10
  phoneNumber: string; // 10-digit local
  network: string; // MTN | TELECEL | AIRTELTIGO
  recipientName?: string;
  clientRef?: string;
}) {
  if (!isDataMartWithdrawalWindowOpen()) {
    return Promise.resolve({
      ok: false,
      httpStatus: null,
      code: "withdrawal_window_closed",
      message: `DataMart withdrawals may only be submitted during ${DATAMART_WITHDRAWAL_WINDOW_LABEL}`,
      data: null,
    } as DmResult);
  }
  const rawBody = JSON.stringify(input);
  const timestamp = Date.now().toString();
  const signature = withdrawalSignature(timestamp, "POST", WITHDRAWAL_PATH, rawBody);
  if (!signature) {
    return Promise.resolve({ ok: false, httpStatus: null, code: "withdrawal_not_configured", message: "DATAMART_WITHDRAWAL_SIGNING_SECRET is not configured - contact DataMart support to enable withdrawal access", data: null } as DmResult);
  }
  return call("", WITHDRAWAL_PATH, {
    method: "POST",
    idempotencyKey: input.clientRef || randomUUID(),
    body: rawBody,
    headers: { "X-Signature": signature, "X-Timestamp": timestamp },
  });
}

/** GET /v1/withdrawals/:reference - poll a payout (status lifecycle in docs). */
export function withdrawalStatus(reference: string) {
  return call("", `${WITHDRAWAL_PATH}/${encodeURIComponent(reference)}`);
}

/** GET /v1/withdrawals?status=&from=&to=&page=&limit= - payout history + summary. */
export function withdrawalList(params: { status?: string; from?: string; to?: string; page?: number; limit?: number } = {}) {
  const q = new URLSearchParams();
  if (params.status) q.set("status", params.status);
  if (params.from) q.set("from", params.from);
  if (params.to) q.set("to", params.to);
  if (params.page) q.set("page", String(params.page));
  if (params.limit) q.set("limit", String(params.limit));
  const qs = q.toString();
  return call("", `${WITHDRAWAL_PATH}${qs ? `?${qs}` : ""}`);
}

/** GET /v1/withdrawals/meta/limits - documented withdrawal constraints. */
export function withdrawalLimits() {
  return call("", `${WITHDRAWAL_PATH}/meta/limits`);
}

// ---------------------------------------------------------------- result checkers

/** GET /api/checkers/products - available checker types, prices and stock. */
export function checkersProducts() {
  return call<{ id?: string; name?: string; description?: string; price?: number; inStock?: boolean; stockCount?: number }[]>(CHECKERS_BASE, "/products");
}

/** POST /api/checkers/purchase - buy one result checker card (SMS delivers PIN). */
export function checkersPurchase(input: {
  checkerType: string; // WAEC | BECE (documented)
  phoneNumber: string;
  ref?: string;
  webhookUrl?: string;
  skipSms?: boolean;
}) {
  return call(CHECKERS_BASE, "/purchase", { method: "POST", body: JSON.stringify(input) });
}

/**
 * POST /api/checkers/bulk-purchase - 1-20 cards of ONE type in a single
 * transaction (all-or-nothing). One SMS for the whole batch unless skipSms.
 */
export function checkersBulkPurchase(input: {
  checkerType: string;
  phoneNumber: string;
  quantity: number; // 1 to 20
  ref?: string;
  webhookUrl?: string;
  skipSms?: boolean;
}) {
  return call(CHECKERS_BASE, "/bulk-purchase", {
    method: "POST",
    body: JSON.stringify({ ...input, quantity: Math.min(20, Math.max(1, Math.round(input.quantity))) }),
  });
}

export interface CheckersOrderStatusData {
  purchaseId?: string;
  reference?: string;
  checkerType?: string;
  serialNumber?: string;
  pin?: string;
  price?: number;
  orderStatus?: string;
  createdAt?: string;
}

/** GET /api/checkers/order-status/:reference - re-read serial + PIN. */
export function checkersOrderStatus(reference: string) {
  return call<CheckersOrderStatusData>(CHECKERS_BASE, `/order-status/${encodeURIComponent(reference)}`);
}

/** GET /api/checkers/purchase-history?page=&limit=&checkerType=. */
export function checkersPurchaseHistory(page = 1, limit = 20, checkerType?: string) {
  const q = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (checkerType) q.set("checkerType", checkerType);
  return call(CHECKERS_BASE, `/purchase-history?${q.toString()}`);
}

/** GET /api/checkers/balance. */
export function checkersBalance() {
  return call(CHECKERS_BASE, "/balance");
}

/** POST /api/checkers/validate-reference - confirm a ref is unused. */
export function checkersValidateReference(reference: string) {
  return call(CHECKERS_BASE, "/validate-reference", { method: "POST", body: JSON.stringify({ reference }) });
}
