"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatGHSPlain } from "@/lib/money";
import { Logo } from "@/components/ui";

export function MockCheckout({
  reference,
  amountMinor,
  sku,
  network,
  capacityGb,
}: {
  reference: string;
  amountMinor: number;
  sku: string;
  network: string;
  capacityGb: number;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<"" | "success" | "failure">("");
  const [error, setError] = useState<string | null>(null);
  const [card, setCard] = useState({ number: "", exp: "", cvv: "" });

  async function settle(outcome: "success" | "failure") {
    setError(null);
    setBusy(outcome);
    try {
      const res = await fetch("/api/mock/payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference, outcome }),
      });
      const data = await res.json();
      if (!res.ok || !data.accepted) {
        setError(data.detail ?? "Gateway error - please retry");
        return;
      }
      router.push(`/orders/${reference}`);
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-brand-mist">
      {/* Gateway-style header */}
      <header className="bg-brand-navy">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-4">
          <Logo size="sm" onDark />
          <span className="chip bg-brand-success/20 text-emerald-300">🔒 SSL secured session</span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10">
        <div className="mb-6 rounded-xl border border-amber-400/60 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">
          Sandbox demo gateway — no real card is processed or stored. Raw card data never reaches the platform
          (the same rule applies with the live gateway: hosted checkout only).
        </div>

        <div className="card overflow-hidden">
          <div className="gradient-gold px-6 py-5">
            <p className="text-xs font-bold uppercase tracking-wider text-brand-navy/70">Payment amount</p>
            <p className="mt-1 text-3xl font-extrabold text-brand-navy">GH₵ {formatGHSPlain(amountMinor)}</p>
            <p className="mt-1 text-sm font-semibold text-brand-navy/80">
              {network} {capacityGb}GB · Order {reference}
            </p>
          </div>

          <div className="p-6">
            <div className="mb-5 flex items-center justify-between rounded-xl bg-brand-cloud px-4 py-3 text-sm">
              <span className="font-semibold text-brand-navy">Merchant</span>
              <span className="font-bold text-brand-navy">DataGHmart Ghana</span>
            </div>

            {/* Cosmetic card fields - client-side only, never submitted */}
            <div className="space-y-4">
              <div>
                <p className="label">Card number</p>
                <input
                  className="input"
                  placeholder="4111 1111 1111 1111"
                  inputMode="numeric"
                  value={card.number}
                  onChange={(e) => setCard({ ...card, number: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="label">Expiry</p>
                  <input className="input" placeholder="MM / YY" value={card.exp} onChange={(e) => setCard({ ...card, exp: e.target.value })} />
                </div>
                <div>
                  <p className="label">CVV</p>
                  <input className="input" placeholder="•••" type="password" value={card.cvv} onChange={(e) => setCard({ ...card, cvv: e.target.value })} />
                </div>
              </div>
            </div>

            <p className="mt-3 text-[11px] text-brand-muted">Cards shown: Visa · Mastercard (Visa accepted; card-only launch)</p>

            {error ? (
              <div className="mt-4 rounded-xl border border-brand-danger/40 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</div>
            ) : null}

            <div className="mt-6 space-y-3">
              <button onClick={() => settle("success")} disabled={busy !== ""} className="btn-gold w-full py-3 text-base">
                {busy === "success" ? "Authorising…" : `Pay GH₵ ${formatGHSPlain(amountMinor)}`}
              </button>
              <button onClick={() => settle("failure")} disabled={busy !== ""} className="btn-outline w-full">
                {busy === "failure" ? "Declining…" : "Simulate declined card (test failure path)"}
              </button>
            </div>
            <p className="mt-4 text-center text-xs text-brand-muted">
              Paying sends a signed webhook to the platform, which verifies it server-side before dispatching to the supplier store.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
