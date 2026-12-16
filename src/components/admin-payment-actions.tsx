"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function VerifyOrderPaymentButton({ providerReference, provider, disabled }: { providerReference?: string | null; provider?: string | null; disabled?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function verify() {
    if (!providerReference) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/payments/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providerReference }),
      });
      const data = await response.json();
      setMessage(data.detail ?? data.error ?? (response.ok ? "Verification checked." : "Could not verify payment."));
      if (response.ok) router.refresh();
    } catch {
      setMessage("Could not reach the payment verifier. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1">
      <button type="button" onClick={() => void verify()} disabled={Boolean(disabled || !providerReference || busy)} className="btn-outline-dark btn-sm">
        {busy ? "Checking…" : provider === "paystack" ? "Verify Paystack" : "Verify payment"}
      </button>
      {message ? <p role="status" className="max-w-40 text-[10px] leading-snug text-slate-400">{message}</p> : null}
    </div>
  );
}

export function DeleteUnverifiedOrderButton({ orderId, disabled, reason }: { orderId: string; disabled?: boolean; reason?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function remove() {
    if (!window.confirm("Remove this stale, unverified order from the active admin list? Payment/fulfilment history is retained, and verified or in-progress orders cannot be removed.")) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Admin removed stale or unverified order from the dashboard" }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not remove order");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not remove order");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1">
      <button type="button" onClick={() => void remove()} disabled={Boolean(disabled || busy)} title={disabled ? reason : "Remove stale unpaid order from active list"} className="btn-ghost-dark btn-sm">
        {busy ? "Removing…" : "Delete"}
      </button>
      {message ? <p role="alert" className="max-w-40 text-[10px] leading-snug text-red-300">{message}</p> : null}
    </div>
  );
}
