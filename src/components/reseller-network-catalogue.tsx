"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { NetworkDot } from "@/components/ui";
import { formatGHC, formatGHCFrom } from "@/lib/money";
import type { StorefrontProduct, MashupPackage } from "@/lib/current-store";
import { BuyFlow } from "@/components/buy-flow";

type NetworkKey = "ALL" | "MTN" | "TELECEL" | "AIRTELTIGO" | "MASHUP";
const NETWORKS: { key: Exclude<NetworkKey, "ALL">; label: string; short: string; blurb: string; ring: string; chip: string }[] = [
  { key: "MTN", label: "MTN", short: "M", blurb: "Live bundle offers", ring: "border-l-[#FFCC00]", chip: "bg-[#FFCC00] text-black" },
  { key: "TELECEL", label: "Telecel", short: "T", blurb: "Live bundle offers", ring: "border-l-[#E60000]", chip: "bg-[#E60000] text-white" },
  { key: "AIRTELTIGO", label: "AirtelTigo", short: "AT", blurb: "Live bundle offers", ring: "border-l-[#0066B3]", chip: "bg-[#0066B3] text-white" },
  { key: "MASHUP", label: "MTN MashUp", short: "M+", blurb: "Data + minutes combos", ring: "border-l-brand-gold", chip: "bg-brand-gold text-white" },
];
const NETWORK_NAMES: Record<string, string> = { MTN: "MTN", TELECEL: "Telecel", AIRTELTIGO: "AirtelTigo" };

export function ResellerNetworkCatalogue({ products, mashupPackages, username, storeName, resellerCode, initialNetwork = null, allowUrlResellerCode = true }: {
  products: StorefrontProduct[];
  mashupPackages: MashupPackage[];
  username: string;
  storeName: string;
  resellerCode: string;
  initialNetwork?: Exclude<NetworkKey, "ALL"> | null;
  allowUrlResellerCode?: boolean;
}) {
  // Match the main storefront's initial MTN tab; All Networks remains available to browse every group.
  const [selected, setSelected] = useState<NetworkKey | null>(initialNetwork);
  const [selectedBundleSku, setSelectedBundleSku] = useState<string | null>(null);
  const [selectedMashupMb, setSelectedMashupMb] = useState<number | null>(null);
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
  const chooseNetwork = (key: Exclude<NetworkKey, "ALL">) => {
    setSelected(key);
    setSelectedBundleSku(null);
    setSelectedMashupMb(null);
  };

  return (
    <section className="mt-6" aria-labelledby="reseller-network-title">
      <div className="py-8 sm:py-10">
        <div className="text-center">
          <p className="section-eyebrow">All networks</p>
          <h2 id="reseller-network-title" className="mt-1 text-2xl font-extrabold text-brand-navy">Choose your network</h2>
          <div className="underline-bar mx-auto" />
          <p className="mt-2 text-sm text-brand-muted">Live Ghana network offers, clearly priced and ready for secure checkout.</p>
        </div>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {NETWORKS.map((network) => {
            const offers = count(network.key);
            const price = startPrice(network.key);
            return (
              <div key={network.key} className={`card flex min-w-0 items-center justify-between gap-3 border-l-4 ${network.ring} p-4`}>
                <div className="min-w-0">
                  <span className={`chip ${network.chip}`}>{network.label}</span>
                  <p className="mt-1 truncate text-xs text-brand-muted">{network.blurb}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-lg font-extrabold text-brand-navy">{offers} <span className="text-sm font-bold text-brand-muted">{network.key === "MASHUP" ? "offers" : "bundles"}</span></p>
                  <p className="text-xs text-brand-muted">from <span className="font-bold text-brand-goldHover">{price === null ? "—" : formatGHCFrom(price)}</span></p>
                </div>
                <button type="button" onClick={() => chooseNetwork(network.key)} className="btn-outline btn-sm shrink-0">View</button>
              </div>
            );
          })}
        </div>
      </div>

      <div id="reseller-bundles" className="scroll-mt-24 py-8 sm:py-10">
        <div className="text-center">
          <p className="section-eyebrow">Data bundles available</p>
          <h2 className="mt-1 text-2xl font-extrabold text-brand-navy">Pick your bundle</h2>
          <div className="underline-bar mx-auto" />
          <p className="mt-2 text-sm text-brand-muted">Select a network, compare sizes and checkout with confidence.</p>
        </div>
        <div className="mt-6 flex flex-wrap justify-center gap-2" role="group" aria-label="Filter bundles by network">
          {NETWORKS.map((network) => <FilterButton key={network.key} label={network.label} short={network.short} network={network.key} active={selected === network.key} onClick={() => chooseNetwork(network.key)} />)}
        </div>

        <div className="mt-5 flex flex-col items-start justify-between gap-4 rounded-2xl border border-brand-gold/30 bg-brand-goldLight/30 p-4 sm:flex-row sm:items-center sm:px-5">
          <div className="min-w-0">
            <p className="font-extrabold text-brand-navy">Buying for more than one number?</p>
            <p className="mt-1 text-sm text-brand-muted">Add 2–10 standard bundles and pay once. Each recipient gets a separate tracked order.</p>
          </div>
          <Link href={`/${username}/bulk`} className="btn-gold min-h-11 w-full shrink-0 sm:w-auto">Bulk purchase</Link>
        </div>

        {!selected ? <p className="mt-8 rounded-2xl border border-dashed border-brand-line px-4 py-8 text-center text-sm text-brand-muted">Choose a network above to see its bundles.</p> : null}
        <div className="mt-8 space-y-8">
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
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                    {bundles.map((bundle) => {
                      const discount = bundle.originalPriceMinor && bundle.originalPriceMinor > bundle.priceMinor
                        ? Math.round(((bundle.originalPriceMinor - bundle.priceMinor) / bundle.originalPriceMinor) * 100)
                        : 0;
                      const expanded = selectedBundleSku === bundle.sku;
                      return <div key={bundle.sku} className="contents">
                        <button type="button" aria-expanded={expanded} onClick={() => { setSelectedBundleSku(expanded ? null : bundle.sku); setSelectedMashupMb(null); }} className={`card group relative flex min-w-0 flex-col items-center gap-1.5 p-5 text-center transition-all hover:-translate-y-1 hover:shadow-pop ${expanded ? "border-brand-gold ring-2 ring-brand-gold/30" : ""}`}>
                          {discount > 0 ? <span className="absolute right-3 top-3 rounded-full bg-brand-danger px-2 py-0.5 text-[10px] font-extrabold text-white">-{discount}%</span> : null}
                          <NetworkDot network={bundle.network} />
                          <span className="text-2xl font-extrabold text-brand-navy">{bundle.capacityGb}GB</span>
                          <span className="text-xs text-brand-muted">{NETWORK_NAMES[bundle.network] ?? bundle.network} Bundle</span>
                          <span className="text-lg font-extrabold text-brand-goldHover">{discount > 0 && bundle.originalPriceMinor ? <span className="mr-2 text-xs font-semibold text-brand-muted line-through">{formatGHC(bundle.originalPriceMinor)}</span> : null}{formatGHC(bundle.priceMinor)}</span>
                          <span className="chip bg-brand-success/15 text-emerald-700">No Expiry</span>
                          <span className="btn-gold btn-sm mt-1.5 w-full">{expanded ? "Selected" : "Buy now"}</span>
                        </button>
                        {expanded ? <div className="col-span-full"><Suspense fallback={<div className="card p-5 text-sm text-brand-muted">Loading secure checkout…</div>}><BuyFlow products={products} lockedResellerCode={resellerCode} lockedStoreName={storeName} initialSku={bundle.sku} allowUrlResellerCode={allowUrlResellerCode} compact onClose={() => setSelectedBundleSku(null)} /></Suspense></div> : null}
                      </div>;
                    })}
                    {mashups.map((offer) => <div key={`mashup-${offer.dataMb}`} className="contents"><button type="button" aria-expanded={selectedMashupMb === offer.dataMb} onClick={() => { setSelectedMashupMb(selectedMashupMb === offer.dataMb ? null : offer.dataMb); setSelectedBundleSku(null); }} className="card group relative flex min-w-0 flex-col items-center gap-1.5 p-5 text-center transition-all hover:-translate-y-1 hover:shadow-pop">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-gold text-[11px] font-extrabold text-white">M+</span>
                      <span className="mt-1 text-sm font-extrabold text-brand-navy">{offer.title}</span>
                      <span className="text-xs leading-relaxed text-brand-muted">{offer.dataMb >= 1024 ? `${(offer.dataMb / 1024).toFixed(2)} GB` : `${offer.dataMb} MB`} data · {offer.onnetMinutes} MTN mins · {offer.offnetMinutes} other mins · {offer.sms} SMS · {offer.validityDays} days</span>
                      <span className="text-lg font-extrabold text-brand-goldHover">{formatGHC(offer.priceMinor)}</span>
                      <span className="chip bg-brand-gold/15 text-brand-goldHover">MTN numbers only</span>
                      <span className="btn-gold btn-sm mt-1.5 w-full">{selectedMashupMb === offer.dataMb ? "Selected" : "Buy now"}</span>
                    </button>{selectedMashupMb === offer.dataMb ? <div className="col-span-full"><Suspense fallback={<div className="card p-5 text-sm text-brand-muted">Loading secure checkout…</div>}><BuyFlow products={products} mashupPackages={mashupPackages} lockedResellerCode={resellerCode} lockedStoreName={storeName} initialMashupDataMb={offer.dataMb} allowUrlResellerCode={allowUrlResellerCode} compact onClose={() => setSelectedMashupMb(null)} /></Suspense></div> : null}</div>)}
                  </div>
                ) : <p className="rounded-2xl border border-dashed border-brand-line px-4 py-6 text-sm text-brand-muted">There are no {network.label} offers available right now.</p>}
              </section>
            );
          })}
        </div>
        <p className="mt-6 text-center text-xs text-brand-muted">Prices shown are {storeName}’s current storefront prices.</p>
      </div>
    </section>
  );
}

function FilterButton({ label, short, network, active, onClick }: { label: string; short?: string; network?: string; active: boolean; onClick: () => void }) {
  const badgeStyle = network === "MTN" ? "bg-[#FFCC00] text-black" : network === "TELECEL" ? "bg-[#E60000] text-white" : network === "AIRTELTIGO" ? "bg-[#0066B3] text-white" : "bg-brand-gold text-white";
  return <button type="button" aria-pressed={active} onClick={onClick} className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold transition-all ${active ? "bg-brand-navy text-white shadow-card" : "border border-brand-line bg-white text-brand-navy hover:border-brand-gold"}`}>
    {short ? <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-extrabold ${badgeStyle}`}>{short}</span> : null}{label}
  </button>;
}
