"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { NetworkDot } from "@/components/ui";
import { BRAND } from "@/lib/brand";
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
  { key: "MTN", label: "MTN", color: "bg-[#FFCC00] text-black", blurb: "YELLO store offers" },
  { key: "TELECEL", label: "Telecel", color: "bg-[#E60000] text-white", blurb: "TELECEL store offers" },
  { key: "AIRTELTIGO", label: "AirtelTigo", color: "bg-[#0066B3] text-white", blurb: "AT_PREMIUM offers" },
];

function price(minor: number) {
  return `GH\u20B5 ${(minor / 100).toFixed(2)}`;
}

/** Network-tabbed bundle grid (structured version of the customer-facing store list). */
export function BundleTabs({ bundles, mashupPackages = [] }: { bundles: BundleItem[]; mashupPackages?: MashupPackage[] }) {
  const [active, setActive] = useState("MTN");
  const [showMashupNotice, setShowMashupNotice] = useState(false);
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
              active === n.key ? "bg-brand-navy text-white shadow-card" : "bg-white text-brand-navy border border-brand-line hover:border-brand-gold"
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
          onClick={() => setShowMashupNotice(true)}
          className="inline-flex items-center gap-2 rounded-full border border-brand-line bg-white px-5 py-2.5 text-sm font-bold text-brand-navy transition-all hover:border-brand-gold hover:text-brand-goldHover"
        >
          MTN MashUp
        </button>
      </div>

      <p className="mt-4 text-center text-sm text-brand-muted">
        {visible.length ? <>{visible.length} bundles available \u00B7 from <span className="font-bold text-brand-goldHover">{price(cheapest)}</span></> : "Network bundles are temporarily unavailable. Please try again shortly."}
      </p>

      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {visible.map((b) => (
          <div key={b.sku} className="card flex flex-col items-center gap-2 p-5 text-center transition-transform hover:-translate-y-0.5">
            <div className="flex items-center gap-2">
              <NetworkDot network={b.network} />
              <span className="text-2xl font-extrabold text-brand-navy">{b.capacityGb}GB</span>
            </div>
            <p className="text-xs text-brand-muted">{b.network === "MTN" ? "MTN Bundle" : b.network === "TELECEL" ? "Telecel Bundle" : "AirtelTigo Bundle"}</p>
            <p className="text-lg font-extrabold text-brand-goldHover">
              {b.originalPriceMinor ? <span className="mr-2 text-xs font-semibold text-brand-muted line-through">{price(b.originalPriceMinor)}</span> : null}
              {price(b.priceMinor)}
            </p>
            <span className="chip bg-brand-success/15 text-emerald-700">No Expiry</span>
            <Link href={`/buy?sku=${b.sku}`} className="btn-gold btn-sm mt-1 w-full">Buy now</Link>
          </div>
        ))}
      </div>
      {showMashupNotice ? (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-brand-navy/60 p-4 backdrop-blur-sm" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setShowMashupNotice(false);
        }}>
          <section role="dialog" aria-modal="true" aria-labelledby="mashup-title" className="w-full max-w-md rounded-3xl border border-brand-gold/30 bg-white p-6 shadow-2xl sm:p-8">
            <span className="chip bg-brand-goldLight text-brand-navy">MTN MashUp</span>
            <h2 id="mashup-title" className="mt-4 text-2xl font-extrabold text-brand-navy">MTN MashUp packages</h2>
            <p className="mt-3 text-sm leading-relaxed text-brand-muted">
              Live MashUp prices below. Order a package on WhatsApp and our team completes it for you, or buy a standard data bundle instantly on the Buy page.
            </p>
            {mashupPackages.length ? (
              <div className="mt-5 grid max-h-[42vh] grid-cols-1 gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
                {mashupPackages.map((offer) => (
                  <div key={`${offer.title}-${offer.priceMinor}`} className="rounded-2xl border border-brand-line bg-brand-mist p-4">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-extrabold text-brand-navy">{offer.title}</p>
                      <span className="shrink-0 text-sm font-extrabold text-brand-goldHover">GH\u20B5 {(offer.priceMinor / 100).toFixed(2)}</span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-brand-muted">{offer.dataMb >= 1024 ? `${(offer.dataMb / 1024).toFixed(2)} GB` : `${offer.dataMb} MB`} data \u00B7 {offer.onnetMinutes} MTN mins \u00B7 {offer.offnetMinutes} other-network mins \u00B7 {offer.sms} SMS \u00B7 {offer.validityDays} days</p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-5 rounded-xl bg-brand-mist p-4 text-sm text-brand-muted">MashUp prices are temporarily unavailable. Standard bundles on the Buy page are still available.</p>
            )}
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <a className="btn-gold flex-1" href={`https://wa.me/233${BRAND.whatsapp.replace(/^0/, "")}`} target="_blank" rel="noreferrer">Order on WhatsApp</a>
              <Link className="btn-outline flex-1" href="/buy" onClick={() => setShowMashupNotice(false)}>Buy a standard bundle</Link>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
