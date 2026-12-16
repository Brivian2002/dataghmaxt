"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { NetworkDot } from "@/components/ui";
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

/** MTN MashUp renders exactly like the other networks - a fourth tab. */
const TABS = [
  { key: "MTN", label: "MTN", color: "bg-[#FFCC00] text-black" },
  { key: "TELECEL", label: "Telecel", color: "bg-[#E60000] text-white" },
  { key: "AIRTELTIGO", label: "AirtelTigo", color: "bg-[#0066B3] text-white" },
  { key: "MASHUP", label: "MTN MashUp", color: "bg-brand-gold text-white" },
];

export function BundleTabs({ bundles, mashupPackages = [] }: { bundles: BundleItem[]; mashupPackages?: MashupPackage[] }) {
  const [active, setActive] = useState<string>("MTN");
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
  const mashupActive = active === "MASHUP";

  return (
    <div>
      <div className="flex flex-wrap justify-center gap-2">
        {TABS.map((n) => (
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
              {n.key === "MTN" ? "M" : n.key === "TELECEL" ? "T" : n.key === "AIRTELTIGO" ? "AT" : "M+"}
            </span>
            {n.label}
          </button>
        ))}
      </div>

      <p className="mt-4 text-center text-sm text-brand-muted">
        {mashupActive ? (
          mashupPackages.length ? (
            <>
              {mashupPackages.length} MashUp packages · data + MTN minutes + SMS combos
            </>
          ) : (
            "MashUp prices are temporarily unavailable. Standard bundles are still available."
          )
        ) : visible.length ? (
          <>
            {visible.length} bundles available · from <span className="font-bold text-brand-goldHover">{formatGHCFrom(cheapest)}</span>
          </>
        ) : (
          "Network bundles are temporarily unavailable. Please try again shortly."
        )}
      </p>

      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {mashupActive
          ? mashupPackages.map((offer) => (
              <div key={`mashup-${offer.dataMb}`} className="card group relative flex flex-col items-center gap-1.5 p-5 text-center transition-all hover:-translate-y-1 hover:shadow-pop">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-gold text-[11px] font-extrabold text-white">M+</span>
                <span className="mt-1 text-sm font-extrabold text-brand-navy">{offer.title}</span>
                <p className="text-xs leading-relaxed text-brand-muted">
                  {offer.dataMb >= 1024 ? `${(offer.dataMb / 1024).toFixed(2)} GB` : `${offer.dataMb} MB`} data · {offer.onnetMinutes} MTN mins · {offer.offnetMinutes} other mins · {offer.sms} SMS · {offer.validityDays} days
                </p>
                <p className="text-lg font-extrabold text-brand-goldHover">{formatGHC(offer.priceMinor)}</p>
                <span className="chip bg-brand-gold/15 text-brand-goldHover">MTN numbers only</span>
                <Link href={`/buy?mashup=${offer.dataMb}`} className="btn-gold btn-sm mt-1.5 w-full">Buy now</Link>
              </div>
            ))
          : visible.map((b) => (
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
    </div>
  );
}
