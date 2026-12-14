"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { NetworkDot } from "@/components/ui";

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

/** Network-tabbed bundle grid (structured version of the DataMart bundle list). */
export function BundleTabs({ bundles }: { bundles: BundleItem[] }) {
  const [active, setActive] = useState("MTN");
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
      </div>

      <p className="mt-4 text-center text-sm text-brand-muted">
        {visible.length} bundles available · from <span className="font-bold text-brand-goldHover">{price(cheapest)}</span>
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
    </div>
  );
}
