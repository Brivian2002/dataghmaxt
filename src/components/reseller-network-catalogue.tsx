"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { formatGHC, formatGHCFrom } from "@/lib/money";
import type { StorefrontProduct, MashupPackage } from "@/lib/current-store";
import { BuyFlow } from "@/components/buy-flow";
import { ResellerBulkPurchase } from "@/components/reseller-bulk-purchase";

type NetworkKey = "MTN" | "TELECEL" | "MASHUP" | "BULK" | "AIRTELTIGO";
const FILTERS: { key: NetworkKey; label: string }[] = [
  { key: "MTN", label: "MTN" },
  { key: "TELECEL", label: "Telecel" },
  { key: "AIRTELTIGO", label: "AirtelTigo" },
  { key: "MASHUP", label: "MashUp" },
  { key: "BULK", label: "Bulk Purchase" },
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
  const [activeMashup, setActiveMashup] = useState<MashupPackage | null>(null);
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
    setActiveMashup(null);
  };

  return (
    <section className="mt-2 rounded-3xl bg-[#080d15] px-3 text-white shadow-xl sm:px-6" aria-labelledby="reseller-network-title">
      <div className="py-5 sm:py-7">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="section-eyebrow">Shop your way</p>
            <h2 id="reseller-network-title" className="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">Choose your network</h2>
            <p className="mt-2 text-sm text-slate-400">Choose a network to explore its available offers.</p>
          </div>
          <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-300">Live catalogue</span>
        </div>
        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {NETWORK_CARDS.map((network) => {
            const offers = count(network.key);
            const price = startPrice(network.key);
            return (
              <button key={network.key} type="button" aria-pressed={selected === network.key} onClick={() => { chooseNetwork(network.key); document.getElementById("reseller-bundles")?.scrollIntoView({ behavior: "smooth", block: "start" }); }} className={`storefront-network-${network.key.toLowerCase()} group relative flex min-h-[104px] min-w-0 items-center gap-3 overflow-hidden rounded-2xl border bg-[#111c2b] p-3 text-left shadow-card transition hover:-translate-y-0.5 hover:border-brand-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold sm:gap-4 sm:p-4 ${selected === network.key ? "border-brand-gold ring-2 ring-brand-gold/60" : "border-white/10"}`}>
                <span className={`relative z-10 flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/10 p-2 ${network.key === "MTN" ? "!bg-[#ffcc00]" : "!bg-white"}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={NETWORK_LOGOS[network.key as keyof typeof NETWORK_LOGOS]} alt={network.key === "MASHUP" ? "MTN logo for MashUp" : `${network.label} logo`} className="max-h-full max-w-full object-contain" />
                </span>
                <span className={`relative z-10 min-w-0 flex-1 ${network.key === "MASHUP" ? "text-[#171717]" : "text-white"}`}>
                  <span className="block whitespace-nowrap text-[13px] font-extrabold sm:text-sm">{network.label}</span>
                  <span className={`mt-1 block text-xs ${network.key === "MASHUP" ? "text-black/70" : "text-slate-200"}`}>{offers} {offers === 1 ? "offer" : "offers"}</span>
                  <span className={`mt-2 block whitespace-nowrap text-[11px] ${network.key === "MASHUP" ? "text-black/70" : "text-slate-200"}`}>{price === null ? "Currently unavailable" : <>From <strong className={`text-xs ${network.key === "MASHUP" ? "text-[#171717]" : "text-white"}`}>{formatGHCFrom(price)}</strong></>}</span>
                </span>
                <span aria-hidden="true" className={`relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition ${network.key === "MASHUP" ? "bg-black/10 text-black group-hover:bg-black/20" : "bg-white/10 text-white group-hover:bg-white/20"}`}>↗</span>
              </button>
            );
          })}
        </div>
      </div>

      <div id="reseller-bundles" className="scroll-mt-32 py-6 sm:py-8">
        <div>
          <p className="section-eyebrow">Explore offers</p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-white">Find your data bundle</h2>
          <p className="mt-2 text-sm text-slate-400">Select a category to browse its available offers.</p>
        </div>
        <div className="nice-scroll -mx-1 mt-5 flex gap-2 overflow-x-auto px-1 pb-2" role="group" aria-label="Filter offers by category">
          {FILTERS.map((network) => <FilterButton key={network.key} network={network.key} label={network.label} active={selected === network.key} onClick={() => chooseNetwork(network.key)} />)}
        </div>

        {selected === "BULK" ? <div className="storefront-bulk mt-5">
          <ResellerBulkPurchase products={products} resellerCode={resellerCode} storeName={storeName} />
        </div> : null}

        {!selected ? <p className="mt-8 rounded-2xl border border-dashed border-white/15 px-4 py-8 text-center text-sm text-slate-400">Choose a network above to see its bundles.</p> : null}
        <div className="mt-8 space-y-8">
          {visibleNetworks.map((network) => {
            const bundles = grouped.get(network.key) ?? [];
            const mashups = network.key === "MASHUP" ? mashupPackages : [];
            const total = network.key === "MASHUP" ? mashups.length : bundles.length;
            return (
              <section key={network.key} aria-labelledby={`reseller-${network.key.toLowerCase()}-title`}>
                <div className="mb-3 flex items-baseline justify-between gap-3">
                  <h3 id={`reseller-${network.key.toLowerCase()}-title`} className="font-extrabold text-white">{network.label}</h3>
                  <span className="text-xs text-slate-400">{total} {total === 1 ? "bundle" : "bundles"}</span>
                </div>
                {total ? (
                  <div className="grid grid-cols-2 items-start gap-2.5 sm:gap-4 sm:grid-cols-3 lg:grid-cols-4">
                    {bundles.map((bundle) => {
                      const discount = bundle.originalPriceMinor && bundle.originalPriceMinor > bundle.priceMinor
                        ? Math.round(((bundle.originalPriceMinor - bundle.priceMinor) / bundle.originalPriceMinor) * 100)
                        : 0;
                      const expanded = selectedBundleSku === bundle.sku;
                      const colored = bundle.network === "TELECEL" || bundle.network === "AIRTELTIGO";
                      const cardColors = bundle.network === "TELECEL"
                        ? "border-[#991b1b] bg-[#b91c1c] text-white focus-visible:ring-white"
                        : bundle.network === "AIRTELTIGO"
                          ? "border-[#06467f] bg-[#0756a3] text-white focus-visible:ring-white"
                          : "border-[#e5b300] bg-[#ffcc00] text-[#111111] focus-visible:ring-black";
                      return <div key={bundle.sku} className={`min-w-0 overflow-hidden rounded-xl ${expanded ? "col-span-2 ring-2 ring-white/70" : ""}`}>
                        <button type="button" aria-expanded={expanded} onClick={() => { setSelectedBundleSku(expanded ? null : bundle.sku); setActiveMashup(null); }} className={`group relative flex min-h-[132px] w-full min-w-0 flex-col rounded-xl border p-3 text-left shadow-sm transition-all hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset sm:min-h-[150px] sm:p-4 ${cardColors}`}>
                          <span className="flex w-full items-center justify-between gap-2">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={NETWORK_LOGOS[bundle.network as keyof typeof NETWORK_LOGOS]} alt="" className={`h-5 max-w-10 object-contain ${colored ? "rounded !bg-white px-0.5" : ""}`} />
                            <span aria-hidden="true" className={`flex h-6 w-6 items-center justify-center rounded-full text-xs ${colored ? "bg-white/20" : "bg-black/10"}`}>{expanded ? "⌃" : "⌄"}</span>
                          </span>
                          {discount > 0 ? <span className={`absolute right-10 top-3 rounded-full bg-black px-2 py-0.5 text-[10px] font-extrabold ${colored ? "text-white" : "text-[#ffcc00]"}`}>-{discount}%</span> : null}
                          <span className="mt-2 text-xl font-extrabold leading-tight sm:text-2xl">{bundle.capacityGb}GB</span>
                          <span className={`text-[11px] ${colored ? "text-white" : "text-black/65"}`}>{NETWORK_NAMES[bundle.network] ?? bundle.network} Bundle</span>
                          <span className="mt-auto flex w-full items-baseline gap-2 pt-2 text-base font-extrabold sm:text-lg">{formatGHC(bundle.priceMinor)}{discount > 0 && bundle.originalPriceMinor ? <span className={`text-[10px] font-semibold line-through ${colored ? "text-white" : "text-black/55"}`}>{formatGHC(bundle.originalPriceMinor)}</span> : null}</span>
                        </button>
                        {expanded ? <div className={`storefront-bundle-checkout border-t border-black/10 p-2 sm:p-3 ${colored ? "bg-[#f8fafc]" : "bg-[#e9b400]"}`}><Suspense fallback={<div className="p-4 text-sm text-[#17243a]">Loading secure checkout…</div>}><BuyFlow products={products} lockedResellerCode={resellerCode} lockedStoreName={storeName} initialSku={bundle.sku} allowUrlResellerCode={allowUrlResellerCode} compact onClose={() => setSelectedBundleSku(null)} onPickBundle={setSelectedBundleSku} /></Suspense></div> : null}
                      </div>;
                    })}
                    {mashups.map((offer) => <article key={`mashup-${offer.dataMb}`} className="flex min-w-0 flex-col rounded-xl border border-[#e5b300] bg-[#ffcc00] p-3 text-[#111111] shadow-sm sm:p-4">
                      <div className="flex items-center gap-2">
                        <span className="flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-wide">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={NETWORK_LOGOS.MASHUP} alt="MTN" className="h-5 max-w-10 object-contain" /> MTN MashUp
                        </span>
                      </div>
                      <p className="mt-2 text-xl font-extrabold leading-tight sm:text-2xl">{formatGHC(offer.priceMinor)}</p>
                      <ul className="mt-3 space-y-1 text-[11px] font-medium leading-snug sm:text-xs">
                        <li className="flex items-center gap-1.5"><OfferIcon type="data" />{offer.dataMb >= 1024 ? `${(offer.dataMb / 1024).toFixed(2)} GB` : `${offer.dataMb} MB`} data</li>
                        <li className="flex items-center gap-1.5"><OfferIcon type="phone" />{offer.onnetMinutes} mins to MTN</li>
                        <li className="flex items-center gap-1.5"><OfferIcon type="phone" />{offer.offnetMinutes} mins to other networks</li>
                        <li className="flex items-center gap-1.5"><OfferIcon type="message" />{offer.sms} SMS</li>
                        <li className="flex items-center gap-1.5"><OfferIcon type="calendar" />Valid {offer.validityDays} days</li>
                      </ul>
                      <button type="button" onClick={() => { setActiveMashup(offer); setSelectedBundleSku(null); }} className="mt-3 min-h-10 w-full rounded-lg bg-black px-3 py-2 text-xs font-extrabold text-[#ffcc00] transition hover:bg-[#17243a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2 focus-visible:ring-offset-[#ffcc00]">Buy</button>
                    </article>)}
                  </div>
                ) : <p className="rounded-2xl border border-dashed border-white/15 px-4 py-6 text-sm text-slate-400">There are no {network.label} offers available right now.</p>}
              </section>
            );
          })}
        </div>
        <p className="mt-6 text-center text-xs text-slate-400">Prices shown are {storeName}’s current storefront prices.</p>
      </div>
      {activeMashup ? <MashupCheckoutDialog offer={activeMashup} products={products} mashupPackages={mashupPackages} resellerCode={resellerCode} storeName={storeName} allowUrlResellerCode={allowUrlResellerCode} onClose={() => setActiveMashup(null)} /> : null}
    </section>
  );
}

function OfferIcon({ type }: { type: "data" | "phone" | "message" | "calendar" }) {
  const paths = {
    data: <><path d="M2 8a9 9 0 0 1 12 0M4.5 10.5a5.5 5.5 0 0 1 7 0M7.9 13h.2" /></>,
    phone: <path d="M3 2.5h2.4l1.1 3-1.3 1.3a10 10 0 0 0 4 4l1.3-1.3 3 1.1V13c0 .6-.5 1-1 1C7 13.6 2.4 9 2 3.5c0-.6.4-1 1-1Z" />,
    message: <path d="M2 3h12v8H7l-3 2v-2H2z" />,
    calendar: <><path d="M2.5 4h11v9.5h-11zM2.5 7h11M5 2v4M11 2v4" /></>,
  };
  return <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5 shrink-0">{paths[type]}</svg>;
}

function FilterButton({ network, label, active, onClick }: { network: NetworkKey; label: string; active: boolean; onClick: () => void }) {
  const badgeSurface = network === "MTN" ? "!bg-[#ffcc00]" : network === "MASHUP" ? "storefront-mashup-badge" : "!bg-white";
  return <button type="button" aria-pressed={active} onClick={onClick} className={`inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 py-2 text-sm font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold ${active ? "border-brand-navy bg-brand-navy text-white shadow-card" : "border-brand-line bg-white text-brand-navy hover:border-brand-gold"}`}>
    <span aria-hidden="true" className={`inline-flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full p-1 text-base font-bold text-[#17243a] ${badgeSurface}`}>
      {network === "BULK" ? "+" : <img src={NETWORK_LOGOS[network]} alt="" className={`max-h-full max-w-full object-contain ${network === "MASHUP" ? "relative z-10" : ""}`} />}
    </span>{label}
  </button>;
}

function MashupCheckoutDialog({ offer, products, mashupPackages, resellerCode, storeName, allowUrlResellerCode, onClose }: {
  offer: MashupPackage;
  products: StorefrontProduct[];
  mashupPackages: MashupPackage[];
  resellerCode: string;
  storeName: string;
  allowUrlResellerCode: boolean;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return <dialog ref={dialogRef} aria-labelledby="mashup-checkout-title" className="storefront-checkout-dialog fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm overflow-y-auto rounded-2xl border-0 bg-white p-0 text-[#17243a] shadow-2xl backdrop:bg-black/75" onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
      <div className="min-w-0">
        <p id="mashup-checkout-title" className="font-extrabold">{offer.title} · {formatGHC(offer.priceMinor)}</p>
        <p className="mt-1 text-[11px] text-slate-600">{offer.dataMb >= 1024 ? `${(offer.dataMb / 1024).toFixed(2)} GB` : `${offer.dataMb} MB`} data · {offer.onnetMinutes} MTN mins · {offer.offnetMinutes} other mins · {offer.sms} SMS · {offer.validityDays} days</p>
      </div>
      <button type="button" aria-label="Close MashUp checkout" onClick={onClose} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xl text-slate-500 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold">×</button>
    </div>
    <div className="storefront-modal-checkout p-4 sm:p-5">
      <Suspense fallback={<p className="text-sm text-slate-600">Loading secure checkout…</p>}>
        <BuyFlow products={products} mashupPackages={mashupPackages} lockedResellerCode={resellerCode} lockedStoreName={storeName} initialMashupDataMb={offer.dataMb} allowUrlResellerCode={allowUrlResellerCode} compact storefrontModal onClose={onClose} />
      </Suspense>
    </div>
  </dialog>;
}
