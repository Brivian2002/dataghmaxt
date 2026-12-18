"use client";

import { useEffect, useState } from "react";
import { OrderTracker } from "@/components/order-tracker";

type TrackerOrder = Parameters<typeof OrderTracker>[0]["initial"];

/** Client lookup form for public order tracking. */
export function TrackClient({ initialQuery = "" }: { initialQuery?: string }) {
  const [reference, setReference] = useState("");
  const [order, setOrder] = useState<TrackerOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function lookup(value = reference) {
    setError(null);
    setOrder(null);
    if (!value.trim()) return;
    setReference(value);
    setBusy(true);
    try {
      const res = await fetch("/api/current-store/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: value.trim() }),
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Order not found");
        return;
      }
      setOrder(data);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (initialQuery.trim()) lookup(initialQuery);
    // The callback reference is intentionally read once when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuery]);

  return (
    <>
      <div className="card mt-6 flex max-w-xl flex-col gap-3 p-5 sm:flex-row">
        <input
          className="input flex-1"
          placeholder="Order reference, transaction ID or phone"
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && lookup()}
        />
        <button onClick={() => lookup()} disabled={busy} className="btn-gold">{busy ? "Searching…" : "Track order"}</button>
      </div>

      {error ? (
        <div className="mt-4 max-w-xl rounded-xl border border-brand-danger/40 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</div>
      ) : null}

      {order ? (
        <div className="mt-10">
          <OrderTracker initial={order} />
        </div>
      ) : null}
    </>
  );
}
