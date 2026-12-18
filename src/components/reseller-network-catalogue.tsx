"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { NetworkDot } from "@/components/ui";
import { formatGHC } from "@/lib/money";
import type { StorefrontProduct, MashupPackage } from "@/lib/current-store";

type NetworkKey = "ALL" | "MTN" | "TELECEL" | "AIRTELTIGO" | "MASHUP";
const NETWORKS: { key: Exclude<NetworkKey, "ALL">; label: string; short: string; blurb: string }[] = [
  { key: "MTN", label: "MTN", short: "M", blurb: "Live bundle offers" },
  { key: "TELECEL", label: "Telecel", short: "T", blurb: "Live bundle offers" },
  { key: "AIRTELTIGO", label: "AirtelTigo", short: "AT", blurb: "Live bundle offers" },
  { key: "MASHUP", label: "MTN MashUp", short: "M+", blurb: "Data + minutes combos" },
];
const NETWORK_NAMES: Record<string, string> = { MTN: "MTN", TELECEL: "Telecel", AIRTELTIGO: "AirtelTigo" };

export function ResellerNetworkCatalogue({ products, mashupPackages, username, storeName }: {
  products: StorefrontProduct[];
  mashupPackages: MashupPackage[];
  username: string;
  storeName: string;
}) {
  const [selected, setSelected] = useState<NetworkKey>("ALL");
  const grouped = useMemo(() => {
    const byNetwork = new Map<string, StorefrontProduct[]>();
    for (const product of products) {
      const items = byNetwork.get(product.network) ?? [];
      items.push(product);
      byNetwork.set(product.network, items);
    }
    for (const items of byNetwork.values()) items.sort((a, b) => a.capacityGb - b.capacityGb);
    return byNetwork;
  }, [products]);

  const count = (key: NetworkKey) => key === "MASHUP" ? mashupPackages.length : (grouped.get(key) ?? []).length;
  const startPrice = (key: NetworkKey) => {
    const prices = key === "MASHUP" ? mashupPackages.map((offer) => offer.priceMinor) : (grouped.get(key) ?? []).map((product) => product.priceMinor);
    return prices.length ? Math.min(...prices) : null;
  };
  const visibleNetworks = NETWORKS.filter((network) => selected === "ALL" || network.key === selected);

  return (
    <section className="mt-6" aria-labelledby="reseller-network-title">
      <div className="rounded-3xl bg-brand-navy px-5 py-6 text-white sm:px-7 sm:py-8">
        <p className="text-xs font-black uppercase tracking-[0.18em] text-brand-goldLight">All networks</p>
        <h2 id="reseller-network-title" className="mt-1 text-2xl font-extrabold">Choose your network</h2>
        <p className="mt-2 max-w-2xl text-sm text-slate-300">Live Ghana network offers, clearly priced and ready for secure checkout.</p>
        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {NETWORKS.map((network) => {
            const offers = count(network.key);
            const price = startPrice(network.key);
            return (
              <button key={network.key} type="button" onClick={() => setSelected(network.key)} aria-pressed={selected === network.key}
                className={`rounded-2xl border p-4 text-left transition hover:-translate-y-0.5 hover:border-brand-gold hover:bg-white/[0.08] ${selected === network.key ? "border-brand-gold bg-white/[0.08]" : "border-white/10 bg-white/[0.04]"}`}>
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2.5">
                    {network.key === "MASHUP" ? <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-brand-gold text-[10px] font-black text-brand-navy">M+</span> : <NetworkDot network={network.key} />}
                    <span className="font-extrabold">{network.label}</span>
                  </span>
                  <span className="text-xs font-bold text-brand-goldLight">View →</span>
                </div>
                <p className="mt-4 text-sm text-slate-300">{offers} {offers === 1 ? "offer" : "offers"} available</p>
                <p className="mt-1 text-xs text-slate-400">{price === null ? "Currently unavailable" : `Starting at ${formatGHC(price)}`}</p>
              </button>
            );
          })}
        </div>
      </div>

      <div id="reseller-bundles" className="mt-8 scroll-mt-24">
        <p className="section-eyebrow">Data bundles available</p>
        <h2 className="mt-1 text-2xl font-extrabold text-brand-navy">Pick your bundle</h2>
        <p className="mt-2 text-sm text-brand-muted">Select a network, compare sizes and checkout with confidence.</p>
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter bundles by network">
          <FilterButton label="All Networks" active={selected === "ALL"} onClick={() => setSelected("ALL")} />
          {NETWORKS.map((network) => <FilterButton key={network.key} label={`${network.short} — ${network.label}`} active={selected === network.key} onClick={() => setSelected(network.key)} />)}
        </div>

        <div className="mt-6 space-y-8">
          {visibleNetworks.map((network) => {
            const bundles = grouped.get(network.key) ?? [];
            const mashups = network.key === "MASHUP" ? mashupPackages : [];
            const total = network.key === "MASHUP" ? mashups.length : bundles.length;
            return (
              <section key={network.key} aria-labelledby={`reseller-${network.key.toLowerCase()}-title`}>
                <div className="mb-3 flex items-baseline justify-between gap-3">
                  <h3 id={`reseller-${network.key.toLowerCase()}-title`} className="font-extrabold text-brand-navy">{network.label}</h3>
                  <span className="text-xs text-brand-muted">{total} {total === 1 ? "bundle" : "bundles"}</span>
                </div>
                {total ? (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    {bundles.map((bundle) => {
                      const discount = bundle.originalPriceMinor && bundle.originalPriceMinor > bundle.priceMinor
                        ? Math.round(((bundle.originalPriceMinor - bundle.priceMinor) / bundle.originalPriceMinor) * 100)
                        : 0;
                      return <Link key={bundle.sku} href={`/${encodeURIComponent(username)}?sku=${encodeURIComponent(bundle.sku)}#buy`} className="card group relative flex min-w-0 flex-col items-center gap-1.5 p-5 text-center transition-all hover:-translate-y-1 hover:shadow-pop">
                        {discount > 0 ? <span className="absolute right-3 top-3 rounded-full bg-brand-danger px-2 py-0.5 text-[10px] font-extrabold text-white">-{discount}%</span> : null}
                        <NetworkDot network={bundle.network} />
                        <span className="text-2xl font-extrabold text-brand-navy">{bundle.capacityGb}GB</span>
                        <span className="text-xs text-brand-muted">{NETWORK_NAMES[bundle.network] ?? bundle.network} Bundle</span>
                        <span className="text-lg font-extrabold text-brand-goldHover">
                          {discount > 0 && bundle.originalPriceMinor ? <span className="mr-2 text-xs font-semibold text-brand-muted line-through">{formatGHC(bundle.originalPriceMinor)}</span> : null}
                          {formatGHC(bundle.priceMinor)}
                        </span>
                        <span className="chip bg-brand-success/15 text-emerald-700">No Expiry</span>
                        <span className="btn-gold btn-sm mt-1.5 w-full">Buy now</span>
                      </Link>;
                    })}
                    {mashups.map((offer) => <Link key={`mashup-${offer.dataMb}`} href={`/${encodeURIComponent(username)}?mashup=${offer.dataMb}#buy`} className="card group relative flex min-w-0 flex-col items-center gap-1.5 p-5 text-center transition-all hover:-translate-y-1 hover:shadow-pop">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-gold text-[11px] font-extrabold text-white">M+</span>
                      <span className="mt-1 text-sm font-extrabold text-brand-navy">{offer.title}</span>
                      <span className="text-xs leading-relaxed text-brand-muted">{offer.dataMb >= 1024 ? `${(offer.dataMb / 1024).toFixed(2)} GB` : `${offer.dataMb} MB`} data · {offer.onnetMinutes} MTN mins · {offer.offnetMinutes} other mins · {offer.sms} SMS · {offer.validityDays} days</span>
                      <span className="text-lg font-extrabold text-brand-goldHover">{formatGHC(offer.priceMinor)}</span>
                      <span className="chip bg-brand-gold/15 text-brand-goldHover">MTN numbers only</span>
                      <span className="btn-gold btn-sm mt-1.5 w-full">Buy now</span>
                    </Link>)}
                  </div>
                ) : <p className="rounded-2xl border border-dashed border-brand-line px-4 py-6 text-sm text-brand-muted">There are no {network.label} offers available right now.</p>}
              </section>
            );
          })}
        </div>
        <p className="mt-6 text-xs text-brand-muted">Prices shown are {storeName}’s current storefront prices.</p>
      </div>
    </section>
  );
}

function FilterButton({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return <button type="button" aria-pressed={active} onClick={onClick} className={`rounded-full border px-3.5 py-2 text-xs font-bold transition ${active ? "border-brand-navy bg-brand-navy text-white" : "border-brand-line bg-white text-brand-navy hover:border-brand-gold"}`}>{label}</button>;
}
