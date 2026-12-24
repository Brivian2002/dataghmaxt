"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/** Poll only while an authenticated admin page is open and the tab is visible. */
export function AdminPaymentAutoVerifier() {
  const router = useRouter();
  const inFlight = useRef(false);

  useEffect(() => {
    let active = true;
    const check = async () => {
      if (!active || document.visibilityState !== "visible" || inFlight.current) return;
      inFlight.current = true;
      try {
        const response = await fetch("/api/admin/payments/auto-verify", {
          method: "POST",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
        if (!response.ok || !active) return;
        window.dispatchEvent(new Event("admin-payment-check-complete"));
        router.refresh();
      } catch {
        // A temporary network issue is retried on the next 30-second interval.
      } finally {
        inFlight.current = false;
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void check();
    };

    void check();
    const timer = window.setInterval(() => void check(), 30_000);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [router]);

  return <span className="sr-only" aria-live="polite">Paystack and main-store DataMat verification run every 30 seconds while the admin dashboard is open.</span>;
}
