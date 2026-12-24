"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { NetworkDot } from "@/components/ui";
import { formatGHC, formatGHCFrom } from "@/lib/money";
import type { StorefrontProduct, MashupPackage } from "@/lib/current-store";
import { BuyFlow } from "@/components/buy-flow";

type NetworkKey = "MTN" | "TELECEL" | "MASHUP" | "BULK" | "AIRTELTIGO";
const FILTERS: { key: NetworkKey; label: string; short: string; chip: string }[] = [
  { key: "MTN", label: "MTN", short: "M", chip: "bg-[#FFCC00] text-black" },
  { key: "TELECEL", label: "Telecel", short: "T", chip: "bg-[#E60000] text-white" },
  { key: "MASHUP", label: "MashUp", short: "M+", chip: "bg-brand-gold text-brand-navy" },
  { key: "BULK", label: "Bulk Purchase", short: "+", chip: "bg-brand-navy text-white" },
  { key: "AIRTELTIGO", label: "AirtelTigo", short: "AT", chip: "bg-[#0066B3] text-white" },
];
const NETWORK_CARD_ORDER: NetworkKey[] = ["MTN", "TELECEL", "AIRTELTIGO", "MASHUP"];
const NETWORK_CARDS = NETWORK_CARD_ORDER.map((key) => FILTERS.find((item) => item.key === key)!);
const NETWORK_LOGOS: Record<"MTN" | "TELECEL" | "AIRTELTIGO" | "MASHUP", string> = {
  MTN: "/network-logos/mtn.svg",
  TELECEL: "/network-logos/telecel.png",
  AIRTELTIGO: "/network-logos/airteltigo.webp",
  MASHUP: "/network-logos/mtn.svg",
};
const NETWORK_NAMES: Record<string, string> = { MTN: "MTN", TELECEL: "Telecel", AIRTELTIGO: "AirtelTigo" };

export function ResellerNetworkCatalogue({ products, mashupPackages, username, storeName, resellerCode, initialNetwork = null, allowUrlResellerCode = true }: {
  products: StorefrontProduct[];
  mashupPackages: MashupPackage[];
  username: string;
  storeName: string;
  resellerCode: string;
  initialNetwork?: NetworkKey | null;
  allowUrlResellerCode?: boolean;
}) {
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
  const visibleNetworks = FILTERS.filter((network) => network.key === selected && network.key !== "BULK");
  const chooseNetwork = (key: NetworkKey) => {
    setSelected(key);
    setSelectedBundleSku(null);
    setSelectedMashupMb(null);
  };

  return (
    <section className="mt-2" aria-labelledby="reseller-network-title">
      <div className="py-5 sm:py-7">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="section-eyebrow">Shop your way</p>
            <h2 id="reseller-network-title" className="mt-1 text-2xl font-extrabold tracking-tight text-brand-navy sm:text-3xl">Choose your network</h2>
            <p className="mt-2 text-sm text-brand-muted">Choose a network to explore its available offers.</p>
          </div>
          <span className="rounded-full border border-brand-line bg-white px-3 py-1.5 text-xs font-bold text-brand-muted">Live catalogue</span>
        </div>
        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {NETWORK_CARDS.map((network) => {
            const offers = count(network.key);
            const price = startPrice(network.key);
            return (
              <button key={network.key} type="button" aria-pressed={selected === network.key} onClick={() => { chooseNetwork(network.key); document.getElementById("reseller-bundles")?.scrollIntoView({ behavior: "smooth", block: "start" }); }} className={`group flex min-h-[104px] min-w-0 items-center gap-3 rounded-2xl border p-3 text-left shadow-card transition hover:-translate-y-0.5 hover:border-brand-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold sm:gap-4 sm:p-4 ${selected === network.key ? "border-brand-gold bg-brand-goldLight/30 ring-1 ring-brand-gold/40" : "border-brand-line bg-white"}`}>
                <span className="flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-brand-line bg-white p-2 sm:h-16 sm:w-24">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={NETWORK_LOGOS[network.key as keyof typeof NETWORK_LOGOS]} alt={network.key === "MASHUP" ? "MTN logo for MashUp" : `${network.label} logo`} className="max-h-full max-w-full object-contain" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-extrabold text-brand-navy sm:text-base">{network.label}</span>
                  <span className="mt-1 block text-xs text-brand-muted">{offers} {offers === 1 ? "offer" : "offers"}</span>
                  <span className="mt-2 block text-xs text-brand-muted">{price === null ? "Currently unavailable" : <>From <strong className="text-sm text-brand-navy">{formatGHCFrom(price)}</strong></>}</span>
                </span>
                <span aria-hidden="true" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-mist text-brand-navy transition group-hover:bg-brand-gold">↗</span>
              </button>
            );
          })}
        </div>
      </div>

      <div id="reseller-bundles" className="scroll-mt-32 py-6 sm:py-8">
        <div>
          <p className="section-eyebrow">Explore offers</p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-brand-navy">Find your bundle</h2>
          <p className="mt-2 text-sm text-brand-muted">Select a category to browse its available offers.</p>
        </div>
        <div className="nice-scroll -mx-1 mt-5 flex gap-2 overflow-x-auto px-1 pb-2" role="group" aria-label="Filter offers by category">
          {FILTERS.map((network) => <FilterButton key={network.key} label={network.label} short={network.short} chip={network.chip} active={selected === network.key} onClick={() => chooseNetwork(network.key)} />)}
        </div>

        {selected === "BULK" ? <div className="mt-5 flex flex-col items-start justify-between gap-4 rounded-2xl border border-brand-gold/30 bg-brand-goldLight/30 p-5 sm:flex-row sm:items-center sm:px-6">
          <div className="min-w-0"><p className="font-extrabold text-brand-navy">Buying for more than one number?</p><p className="mt-1 text-sm leading-relaxed text-brand-muted">{resellerCode ? "Add 2–10 standard bundles and pay once. Each recipient gets a separate tracked order." : "Bulk checkout is available through participating reseller storefronts."}</p></div>
          {resellerCode ? <Link href={`/${encodeURIComponent(username)}/bulk`} className="btn-gold min-h-11 w-full shrink-0 sm:w-auto">Open bulk purchase</Link> : null}
        </div> : null}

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

function FilterButton({ label, short, chip, active, onClick }: { label: string; short: string; chip: string; active: boolean; onClick: () => void }) {
  return <button type="button" aria-pressed={active} onClick={onClick} className={`inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold ${active ? "border-brand-navy bg-brand-navy text-white shadow-card" : "border-brand-line bg-white text-brand-navy hover:border-brand-gold"}`}>
    <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-extrabold ${chip}`}>{short}</span>{label}
  </button>;
}
