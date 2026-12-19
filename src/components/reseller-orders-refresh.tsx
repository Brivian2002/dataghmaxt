"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function ResellerOrdersRefresh() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function refresh() {
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/reseller/orders/refresh", { method: "POST", cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not refresh order statuses.");
      setMessage(data.inFlight === 0
        ? "No paid orders are currently awaiting delivery."
        : `Checked ${data.polled} active order${data.polled === 1 ? "" : "s"}; ${data.newlyCompleted} newly confirmed delivered.`);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not refresh order statuses.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1 sm:items-end">
      <button type="button" onClick={() => void refresh()} disabled={busy} className="btn-outline-dark btn-sm inline-flex items-center gap-2" aria-label="Refresh order statuses">
        <svg aria-hidden="true" className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path strokeLinecap="round" strokeLinejoin="round" d="M20 7v5h-5M4 17v-5h5" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M5.6 9a7 7 0 0 1 11.8-2L20 12M4 12l2.6 5a7 7 0 0 0 11.8-2" />
        </svg>
        {busy ? "Checking…" : "Refresh statuses"}
      </button>
      {message ? <p role="status" aria-live="polite" className="max-w-xs text-right text-[11px] text-slate-400">{message}</p> : null}
    </div>
  );
}
