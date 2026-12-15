"use client";

import { useEffect, useState } from "react";
import { formatGHCFrom } from "@/lib/money";

export function StorefrontNotices({
  promoCount,
  cheapestMinor,
}: {
  promoCount: number;
  cheapestMinor: number | null;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const key = "dataghmart-price-update-dismissed-at";
    const previous = Number(window.localStorage.getItem(key) ?? 0);
    if (Date.now() - previous > 24 * 60 * 60 * 1000) {
      const timer = window.setTimeout(() => setOpen(true), 700);
      return () => window.clearTimeout(timer);
    }
  }, []);

  function dismiss() {
    window.localStorage.setItem("dataghmart-price-update-dismissed-at", String(Date.now()));
    setOpen(false);
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-brand-navy/60 p-4 backdrop-blur-sm" onMouseDown={(event) => {
      if (event.target === event.currentTarget) dismiss();
    }}>
      <section role="dialog" aria-modal="true" aria-labelledby="price-update-title" className="w-full max-w-md rounded-3xl border border-brand-gold/30 bg-white p-6 shadow-2xl sm:p-8">
        <span className="chip bg-brand-goldLight text-brand-navy">Price update</span>
        <h2 id="price-update-title" className="mt-4 text-2xl font-extrabold text-brand-navy">A quick note before you buy</h2>
        <p className="mt-3 text-sm leading-relaxed text-brand-muted">
          Bundle prices and availability are loaded from the current CheapData customer shop. {promoCount > 0
            ? "Promotional prices are shown when the live shop supplies them; offers can change or end at any time."
            : "Prices can change as the live store is updated."} The final amount is checked again before payment.
        </p>
        {cheapestMinor ? <p className="mt-4 rounded-xl bg-brand-mist px-4 py-3 text-sm font-semibold text-brand-navy">Current live offers start from <span className="text-brand-goldHover">{formatGHCFrom(cheapestMinor)}</span>.</p> : null}
        <button type="button" onClick={dismiss} className="btn-gold mt-6 w-full">Got it</button>
      </section>
    </div>
  );
}
