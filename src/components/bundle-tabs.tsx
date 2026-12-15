"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { NetworkDot } from "@/components/ui";
import { BRAND } from "@/lib/brand";
import { formatGHC, formatGHCFrom } from "@/lib/money";
import type { MashupPackage } from "@/lib/current-store";

export interface BundleItem {
  sku: string;
  network: string;
  capacityGb: number;
  displayName: string;
  priceMinor: number;
  originalPriceMinor?: number | null;
}

const NETWORKS = [
  { key: "MTN", label: "MTN", color: "bg-[#FFCC00] text-black" },
  { key: "TELECEL", label: "Telecel", color: "bg-[#E60000] text-white" },
  { key: "AIRTELTIGO", label: "AirtelTigo", color: "bg-[#0066B3] text-white" },
];

/** Network-tabbed bundle grid with the live MTN MashUp packages modal. */
export function BundleTabs({ bundles, mashupPackages = [] }: { bundles: BundleItem[]; mashupPackages?: MashupPackage[] }) {
  const [active, setActive] = useState<string>("MTN");
  const [showMashup, setShowMashup] = useState(false);
  const grouped = useMemo(() => {
    const map = new Map<string, BundleItem[]>();
    for (const b of bundles) {
      if (!map.has(b.network)) map.set(b.network, []);
      map.get(b.network)!.push(b);
    }
    return map;
  }, [bundles]);

  const visible = grouped.get(active) ?? [];
  const cheapest = visible.length ? Math.min(...visible.map((b) => b.priceMinor)) : 0;

  return (
    <div>
      <div className="flex flex-wrap justify-center gap-2">
        {NETWORKS.map((n) => (
          <button
            key={n.key}
            onClick={() => setActive(n.key)}
            className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold transition-all ${
              active === n.key
                ? "bg-brand-navy text-white shadow-card"
                : "border border-brand-line bg-white text-brand-navy hover:border-brand-gold"
            }`}
          >
            <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-extrabold ${n.color}`}>
              {n.key === "MTN" ? "M" : n.key === "TELECEL" ? "T" : "AT"}
            </span>
            {n.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setShowMashup(true)}
          className="inline-flex items-center gap-2 rounded-full border border-brand-gold bg-brand-gold/10 px-5 py-2.5 text-sm font-bold text-brand-goldHover transition-all hover:bg-brand-gold hover:text-brand-navy"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 3v18M3 12h18" /></svg>
          MTN MashUp
        </button>
      </div>

      <p className="mt-4 text-center text-sm text-brand-muted">
        {visible.length ? (
          <>
            {visible.length} bundles available · from <span className="font-bold text-brand-goldHover">{formatGHCFrom(cheapest)}</span>
          </>
        ) : (
          "Network bundles are temporarily unavailable. Please try again shortly."
        )}
      </p>

      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {visible.map((b) => (
          <div key={b.sku} className="card group relative flex flex-col items-center gap-1.5 p-5 text-center transition-all hover:-translate-y-1 hover:shadow-pop">
            {b.originalPriceMinor && b.originalPriceMinor > b.priceMinor ? (
              Math.round(((b.originalPriceMinor - b.priceMinor) / b.originalPriceMinor) * 100) > 0 ? (
                <span className="absolute right-3 top-3 rounded-full bg-brand-danger px-2 py-0.5 text-[10px] font-extrabold text-white">
                  -{Math.round(((b.originalPriceMinor - b.priceMinor) / b.originalPriceMinor) * 100)}%
                </span>
              ) : null
            ) : null}
            <NetworkDot network={b.network} />
            <span className="text-2xl font-extrabold text-brand-navy">{b.capacityGb}GB</span>
            <p className="text-xs text-brand-muted">{b.network === "MTN" ? "MTN Bundle" : b.network === "TELECEL" ? "Telecel Bundle" : "AirtelTigo Bundle"}</p>
            <p className="text-lg font-extrabold text-brand-goldHover">
              {b.originalPriceMinor && b.originalPriceMinor > b.priceMinor ? (
                <span className="mr-2 text-xs font-semibold text-brand-muted line-through">{formatGHC(b.originalPriceMinor)}</span>
              ) : null}
              {formatGHC(b.priceMinor)}
            </p>
            <span className="chip bg-brand-success/15 text-emerald-700">No Expiry</span>
            <Link href={`/buy?sku=${b.sku}`} className="btn-gold btn-sm mt-1.5 w-full">Buy now</Link>
          </div>
        ))}
      </div>

      {showMashup ? (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-brand-navy/60 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setShowMashup(false);
          }}
        >
          <section role="dialog" aria-modal="true" aria-labelledby="mashup-title" className="w-full max-w-md rounded-3xl border border-brand-gold/30 bg-white p-6 shadow-2xl sm:p-8">
            <span className="chip bg-brand-goldLight text-brand-navy">MTN MashUp</span>
            <h2 id="mashup-title" className="mt-4 text-2xl font-extrabold text-brand-navy">MTN MashUp packages</h2>
            <p className="mt-3 text-sm leading-relaxed text-brand-muted">
              Live MashUp prices below. Order a package on WhatsApp and our team completes it for you, or buy a standard data bundle instantly on the Buy page.
            </p>
            {mashupPackages.length ? (
              <div className="nice-scroll mt-5 grid max-h-[42vh] grid-cols-1 gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
                {mashupPackages.map((offer) => (
                  <div key={`${offer.title}-${offer.priceMinor}`} className="rounded-2xl border border-brand-line bg-brand-mist p-4">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-extrabold text-brand-navy">{offer.title}</p>
                      <span className="shrink-0 text-sm font-extrabold text-brand-goldHover">{formatGHC(offer.priceMinor)}</span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-brand-muted">
                      {offer.dataMb >= 1024 ? `${(offer.dataMb / 1024).toFixed(2)} GB` : `${offer.dataMb} MB`} data · {offer.onnetMinutes} MTN mins · {offer.offnetMinutes} other-network mins · {offer.sms} SMS · {offer.validityDays} days
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-5 rounded-xl bg-brand-mist p-4 text-sm text-brand-muted">MashUp prices are temporarily unavailable. Standard bundles on the Buy page are still available.</p>
            )}
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <a
                className="btn-gold flex-1"
                href={`${BRAND.whatsappChatUrl}&text=${encodeURIComponent("Hello DataGHmart, I want to order an MTN MashUp package.")}`}
                target="_blank"
                rel="noreferrer"
              >
                Order on WhatsApp
              </a>
              <Link className="btn-outline flex-1" href="/buy" onClick={() => setShowMashup(false)}>Buy a standard bundle</Link>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
