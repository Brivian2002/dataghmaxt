"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatGHC } from "@/lib/money";

interface FourStageApi {
  current: number;
  stages: Array<{ key: string; label: string; state: "done" | "active" | "todo" | "error" | "refunded" }>;
  terminal: boolean;
  awaitingPayment: boolean;
}

interface OrderView {
  reference: string;
  sku: string;
  network: string;
  capacityGb: number;
  amountMinor: number;
  recipient: string;
  paymentStatus: string;
  supplierStatus: string;
  stage: string;
  supplierName: string | null;
  createdAt: string;
  updatedAt: string;
  estimatedArrivalAt?: string | null;
  trackingSource?: "current_store" | "mashup";
  paymentProvider?: string | null;
  fourStage?: FourStageApi;
  bundleSummary?: string;
  autoRefresh?: boolean;
}

const NETWORK_NAMES: Record<string, string> = { MTN: "MTN", TELECEL: "Telecel", AIRTELTIGO: "AirtelTigo" };

const TERMINAL = ["completed", "refunded", "cancelled", "manual_review", "supplier_failed", "refund_pending"];

function safeDateTime(value?: string) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("en-GB");
}

function formatRemaining(totalSeconds: number) {
  const seconds = Math.max(0, Math.ceil(totalSeconds));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  if (minutes < 60) return `${minutes}m ${String(remainingSeconds).padStart(2, "0")}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${String(minutes % 60).padStart(2, "0")}m`;
}

function formatStatus(value: string) {
  return value.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function timelineSteps(stage: string) {
  const idx = [
    "created",
    "awaiting_payment",
    "payment_verified",
    "dispatch_pending",
    "supplier_processing",
    "completed",
  ].indexOf(stage);
  return idx;
}

export function OrderTracker({ initial, showPaymentBanner = false }: { initial: OrderView; showPaymentBanner?: boolean }) {
  const [order, setOrder] = useState(initial);
  const [refreshNote, setRefreshNote] = useState<string | null>(null);
  const [resuming, setResuming] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const refreshRef = useRef<((reason: "manual" | "return" | "interval") => void) | null>(null);
  const refreshInFlight = useRef(false);

  /** Resume the saved provider checkout for an unpaid order and redirect. */
  async function resumePayment() {
    const isDataMatResume = order.paymentProvider === "datamart_store";
    let checkoutTab: Window | null = null;
    let checkoutTabOpened = false;
    if (isDataMatResume) {
      checkoutTab = window.open("about:blank", "_blank");
      if (!checkoutTab) {
        setRefreshNote("Allow pop-ups for DataGHmart to open DataMat checkout in a separate tab.");
        return;
      }
      checkoutTab.opener = null;
    }
    setResuming(true);
    try {
      const res = await fetch("/api/payments/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference: order.reference }),
      });
      const data = await res.json();
      if (isDataMatResume && res.ok && data.paid) {
        setRefreshNote("Payment is already confirmed. This tracker will keep updating.");
        return;
      }
      if (res.ok && data.checkoutUrl) {
        if (isDataMatResume) {
          if (data.provider !== "datamart_store" || !checkoutTab || checkoutTab.closed) {
            setRefreshNote("DataMat checkout could not open in a separate tab. This tracker remains open; try again.");
            return;
          }
          checkoutTab.location.replace(data.checkoutUrl);
          checkoutTabOpened = true;
          setRefreshNote("DataMat checkout opened in a separate tab. Keep this tracker open for payment and delivery updates.");
          return;
        }
        window.location.href = data.checkoutUrl;
        return;
      }
      setRefreshNote(data.error ?? "Payment gateway unavailable - please try again.");
    } catch {
      setRefreshNote("Payment gateway unavailable - please try again.");
    } finally {
      if (checkoutTab && !checkoutTabOpened && !checkoutTab.closed) checkoutTab.close();
      setResuming(false);
    }
  }

  useEffect(() => {
    if (TERMINAL.includes(order.stage) || order.fourStage?.terminal) return;
    let active = true;
    let lastPaymentVerificationAt = 0;
    let lastExternalRefreshAt = 0;
    const isDataMat = order.paymentProvider === "datamart_store" && !order.trackingSource;

    async function refresh(reason: "manual" | "return" | "interval") {
      if (refreshInFlight.current) return;
      if (order.trackingSource === "current_store" && Date.now() - lastExternalRefreshAt < 30_000) return;
      refreshInFlight.current = true;
      if (active) setRefreshing(true);
      try {
        const verificationInterval = isDataMat && reason !== "interval" ? 5_000 : 20_000;
        if (
          order.stage === "awaiting_payment" &&
          order.trackingSource !== "current_store" &&
          order.trackingSource !== "mashup" &&
          Date.now() - lastPaymentVerificationAt >= verificationInterval
        ) {
          lastPaymentVerificationAt = Date.now();
          await fetch(`/api/checkout/${encodeURIComponent(order.reference)}/status`, { cache: "no-store" });
        }
        if (order.trackingSource === "current_store") lastExternalRefreshAt = Date.now();
        const res = order.trackingSource === "current_store"
          ? await fetch("/api/current-store/track", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ query: order.reference }),
              cache: "no-store",
            })
          : await fetch(`/api/orders/${encodeURIComponent(order.reference)}`, { cache: "no-store" });
        if (res.ok) {
          const updated = await res.json();
          if (active) {
            setOrder({ ...updated, paymentProvider: initial.paymentProvider, trackingSource: initial.trackingSource });
            setRefreshNote(null);
          }
        } else if (active) {
          setRefreshNote("Live updates paused - check the status again shortly.");
        }
      } catch {
        if (active) setRefreshNote("Live updates paused - check the status again shortly.");
      } finally {
        refreshInFlight.current = false;
        if (active) setRefreshing(false);
      }
    }

    refreshRef.current = (reason) => { void refresh(reason); };
    const onReturn = () => {
      if (isDataMat && document.visibilityState === "visible") void refresh("return");
    };
    if (isDataMat) {
      window.addEventListener("focus", onReturn);
      document.addEventListener("visibilitychange", onReturn);
    }
    const timer = window.setInterval(() => { void refresh("interval"); }, 15_000);
    return () => {
      active = false;
      refreshRef.current = null;
      window.clearInterval(timer);
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [order.reference, order.stage, order.fourStage?.terminal, order.paymentProvider, order.trackingSource, initial.paymentProvider, initial.trackingSource]);

  useEffect(() => {
    const eta = order.estimatedArrivalAt ? Date.parse(order.estimatedArrivalAt) : Number.NaN;
    if (!Number.isFinite(eta) || eta <= Date.now() || order.stage === "completed") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [order.estimatedArrivalAt, order.stage]);

  const activeIdx = timelineSteps(order.stage);
  const failed = ["payment_failed", "abandoned"].includes(order.paymentStatus) || ["manual_review", "supplier_failed", "cancelled"].includes(order.supplierStatus) || order.stage === "cancelled";
  const refunded = ["refunded", "refund_pending", "chargeback"].includes(order.paymentStatus);
  const cancelled = order.stage === "cancelled" && !failed;
  const etaTime = order.estimatedArrivalAt ? Date.parse(order.estimatedArrivalAt) : Number.NaN;
  const hasSupplierEta = Number.isFinite(etaTime);
  const etaLabel = hasSupplierEta ? new Date(etaTime).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : null;
  const secondsRemaining = hasSupplierEta ? Math.max(0, Math.ceil((etaTime - now) / 1_000)) : null;
  const isDataMatOrder = order.paymentProvider === "datamart_store" && !order.trackingSource;
  const paymentVerified = order.paymentStatus === "payment_verified";
  const paymentFailed = ["payment_failed", "abandoned"].includes(order.paymentStatus);
  const paymentRefunded = ["refunded", "refund_pending", "chargeback"].includes(order.paymentStatus);
  const steps = [
    { label: "Order created", hint: "Bundle reserved at quoted price" },
    { label: "Payment", hint: "Awaiting secure card payment" },
    { label: "Verified", hint: "Confirmed server-side by our team & gateway" },
    { label: "Dispatch", hint: "Sent to the eligible supplier store" },
    { label: "Delivery", hint: "Supplier processing the bundle" },
    { label: "Delivered", hint: "Bundle received by recipient" },
  ];

  return (<>
    {showPaymentBanner ? (
      <div role="status" aria-live="polite" className={`mb-8 rounded-2xl border px-4 py-3 text-sm ${paymentVerified ? "border-emerald-200 bg-emerald-50 text-emerald-800" : paymentFailed ? "border-red-200 bg-red-50 text-red-800" : "border-brand-gold/30 bg-brand-goldLight/30 text-brand-navy"}`}>
        <p className="font-extrabold">{paymentVerified ? "Payment confirmed." : paymentFailed ? "Payment was not confirmed." : paymentRefunded ? "Refund status in progress." : "Payment pending — we are confirming your checkout."}</p>
        <p className="mt-1 text-xs opacity-80">{isDataMatOrder && !paymentVerified && !paymentFailed && !paymentRefunded ? "After paying in the other tab, return to this DataGHmart tab. If another store appears, switch back here to check this order before paying again." : "This order remains on DataGHmart while payment verification and delivery updates are completed."}</p>
      </div>
    ) : null}
    <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
      <div className="card min-w-0 p-4 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="section-eyebrow">Order reference</p>
            <p className="mt-1 text-2xl font-extrabold tracking-tight text-brand-navy">{order.reference}</p>
          </div>
          <span className={`chip ${failed ? "bg-brand-danger/15 text-red-700" : refunded ? "bg-brand-info/15 text-blue-700" : cancelled ? "bg-brand-line text-brand-muted" : order.stage === "completed" ? "bg-brand-success/15 text-emerald-700" : "bg-brand-gold/15 text-brand-goldHover"}`}>
            {failed ? "Needs attention" : refunded ? "Refund path" : cancelled ? "Cancelled" : order.stage === "completed" ? "Delivered ✓" : order.fourStage?.awaitingPayment ? "Payment pending" : "In progress"}
          </span>
        </div>

        <section aria-label="Live order status" className="mt-5 rounded-xl border border-brand-line bg-white p-3 shadow-sm">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <p className="text-xs font-extrabold text-brand-navy">Order progress</p>
            <p className="text-[10px] text-brand-muted">Order updated {safeDateTime(order.updatedAt)}</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <div className="rounded-lg bg-brand-cloud px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-brand-muted">Payment</p>
              <p className="mt-0.5 text-xs font-bold text-brand-navy">{formatStatus(order.paymentStatus)}</p>
            </div>
            <div className="rounded-lg bg-brand-cloud px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-brand-muted">Delivery</p>
              <p className="mt-0.5 text-xs font-bold text-brand-navy">{formatStatus(order.supplierStatus)}</p>
            </div>
            {hasSupplierEta ? (
              <div className="col-span-2 rounded-lg bg-brand-cloud px-3 py-2 sm:col-span-1">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-brand-muted">Supplier ETA</p>
                <p className="mt-0.5 text-xs font-bold text-brand-navy">{etaLabel}</p>
              </div>
            ) : null}
          </div>
        </section>

        {/* 4-stage tracker (Part 1.3): Payment Confirmed -> Order Processing -> Sending Data -> Successfully Delivered */}
        {order.fourStage ? (
          <ol className="mt-8 space-y-0">
            {order.fourStage.stages.map((s, i, arr) => {
              const done = s.state === "done";
              const current = s.state === "active";
              const errored = s.state === "error";
              const refundedStage = s.state === "refunded";
              return (
                <li key={s.key} className="relative flex gap-4 pb-8 last:pb-0">
                  {i < arr.length - 1 ? (
                    <span className={`absolute left-[15px] top-8 h-[calc(100%-2rem)] w-0.5 ${done || (errored && i === 0) ? "bg-brand-success" : "bg-brand-line"}`} />
                  ) : null}
                  <span
                    className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${
                      errored
                        ? "bg-brand-danger text-white"
                        : refundedStage
                          ? "bg-brand-line text-brand-muted"
                          : done
                            ? "bg-brand-success text-white"
                            : current
                              ? "bg-gradient-to-br from-brand-yellow to-brand-gold text-white shadow-pop"
                              : "bg-white border-2 border-brand-line text-brand-muted"
                    }`}
                  >
                    {errored ? "!" : done ? "\u2713" : i + 1}
                  </span>
                  <div className="pt-1">
                    <p className={`text-sm font-bold ${done || current ? "text-brand-navy" : "text-brand-muted"}`}>{s.label}</p>
                    <p className="text-xs text-brand-muted">
                      {i === 0
                        ? "Confirmed server-side by the payment gateway"
                        : i === 1
                          ? "Order queued with our supplier store"
                          : i === 2
                            ? "Data bundle being sent to the recipient"
                            : "Bundle received by the recipient"}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
        <ol className="mt-8 space-y-0">
          {steps.map((s, i) => {
            const done = !failed && !refunded && activeIdx >= i && (i !== 1 || activeIdx > 1 || order.paymentStatus !== "awaiting_payment");
            const current = !failed && !refunded && activeIdx === i;
            const errored = failed && i >= 4;
            return (
              <li key={s.label} className="relative flex gap-4 pb-8 last:pb-0">
                {i < steps.length - 1 ? (
                  <span className={`absolute left-[15px] top-8 h-[calc(100%-2rem)] w-0.5 ${done && !errored ? "bg-brand-success" : "bg-brand-line"}`} />
                ) : null}
                <span
                  className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${
                    errored
                      ? "bg-brand-danger text-white"
                      : done
                        ? "bg-brand-success text-white"
                        : current
                          ? "bg-gradient-to-br from-brand-yellow to-brand-gold text-white shadow-pop"
                          : "bg-white border-2 border-brand-line text-brand-muted"
                  }`}
                >
                  {errored ? "!" : done ? "\u2713" : i + 1}
                </span>
                <div className="pt-1">
                  <p className={`text-sm font-bold ${done || current ? "text-brand-navy" : "text-brand-muted"}`}>{s.label}</p>
                  <p className="text-xs text-brand-muted">{s.hint}</p>
                </div>
              </li>
            );
          })}
        </ol>
        )}

        {failed ? (
          <div className="mt-4 rounded-xl border border-brand-danger/40 bg-red-50 px-4 py-3 text-sm text-red-700">
            We hit a supplier problem. Our team is reviewing this order — a safe alternative dispatch or a full refund
            will be actioned. Your payment record is intact.
          </div>
        ) : null}
        {refunded ? (
          <div className="mt-4 rounded-xl border border-brand-info/40 bg-blue-50 px-4 py-3 text-sm text-blue-700">
            This order is on the refund path through the payment gateway. Track the refund from your payment provider
            statement; the platform ledger mirrors it.
          </div>
        ) : null}

        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/buy" className="btn-gold btn-sm">Buy another bundle</Link>
          <Link href="/track" className="btn-outline btn-sm">Track another order</Link>
          {isDataMatOrder && !TERMINAL.includes(order.stage) && !order.fourStage?.terminal ? (
            <button type="button" onClick={() => refreshRef.current?.("manual")} disabled={refreshing} className="btn-outline btn-sm">
              {refreshing ? "Checking status…" : "Check payment and delivery status"}
            </button>
          ) : null}
          {isDataMatOrder && paymentVerified ? (
            <Link href={`/payment-confirmation/${encodeURIComponent(order.reference)}`} className="btn-outline btn-sm">View DataGHmart confirmation</Link>
          ) : null}
          {order.stage === "awaiting_payment" && order.trackingSource !== "current_store" && order.trackingSource !== "mashup" ? (
            <button onClick={resumePayment} disabled={resuming} className="btn-navy btn-sm">
              {resuming ? "Opening checkout…" : order.paymentProvider === "datamart_store" ? "Open DataMat checkout" : "Resume payment"}
            </button>
          ) : null}
        </div>
        {!TERMINAL.includes(order.stage) && !order.fourStage?.terminal ? (
          <p className="mt-4 text-xs text-brand-muted">{refreshNote ?? "This page refreshes itself every few seconds."}</p>
        ) : null}
      </div>

      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="card p-5">
          <p className="text-sm font-extrabold text-brand-navy">Bundle details</p>
          <div className="mt-3 space-y-2 text-sm">
            <Row label="Bundle" value={order.bundleSummary ?? `${NETWORK_NAMES[order.network] ?? order.network} ${order.capacityGb}GB`} />
            <Row label="Amount" value={formatGHC(order.amountMinor)} strong />
            <Row label="Recipient" value={order.recipient} />
            <Row label="Placed" value={safeDateTime(order.createdAt)} />
            <Row label="Updated" value={safeDateTime(order.updatedAt)} />
            {order.supplierName ? <Row label="Fulfilled by" value={order.supplierName} /> : null}
          </div>
          <div className="mt-4 rounded-xl bg-brand-cloud px-4 py-3 text-xs text-brand-muted">
            {order.stage === "completed" ? (
              <>Delivery confirmed. Keep this reference for support.</>
            ) : hasSupplierEta ? (
              <>
                Supplier estimate: <strong className="text-brand-navy">{etaLabel}</strong>.
                {secondsRemaining !== null && secondsRemaining > 0 ? <span className="mt-1 block font-semibold text-brand-navy">Approx. {formatRemaining(secondsRemaining)} remaining</span> : secondsRemaining === 0 ? <span className="mt-1 block">Estimate time reached; the live status is still being checked.</span> : null}
                <span className="mt-1 block text-[10px]">This estimate is provided by the supplier and refreshed with tracking.</span>
              </>
            ) : TERMINAL.includes(order.stage) || order.fourStage?.terminal ? (
              <>Tracking has ended. See the order status above for the latest result.</>
            ) : (
              <>No supplier ETA is available yet. This timeline continues to refresh with the order status.</>
            )}
          </div>
        </div>
      </aside>
    </div>
  </>);
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-brand-muted">{label}</span>
      <span className={`text-right ${strong ? "font-extrabold text-brand-navy" : "font-semibold text-brand-navy"}`}>{value}</span>
    </div>
  );
}
