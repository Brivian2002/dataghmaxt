"use client";

import { useState } from "react";
import { BRAND } from "@/lib/brand";
import { formatGHC } from "@/lib/money";
import type { MashupPackage } from "@/lib/current-store";

/**
 * MTN MashUp live-price card + modal for the self-contained reseller storefront.
 * Prices refresh from the supplier store on every page load; orders are
 * completed by the DataGHmart team on WhatsApp (or the store's own WhatsApp).
 */
export function MashupCard({
  packages,
  storeName,
  storeWhatsapp,
}: {
  packages: MashupPackage[];
  storeName: string;
  storeWhatsapp: string;
}) {
  const [open, setOpen] = useState(false);
  const orderUrl = storeWhatsapp
    ? `https://wa.me/${storeWhatsapp}?text=${encodeURIComponent(`Hello ${storeName}, I want to order an MTN MashUp package.`)}`
    : `${BRAND.whatsappChatUrl}&text=${encodeURIComponent(`Hello ${storeName}, I want to order an MTN MashUp package.`)}`;

  return (
    <>
      <div className="card flex flex-col gap-4 border-brand-gold/40 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#FFCC00] text-sm font-extrabold text-black">M</span>
          <div>
            <p className="font-extrabold text-brand-navy">MTN MashUp packages</p>
            <p className="mt-1 max-w-md text-sm leading-relaxed text-brand-muted">
              Voice minutes, data and SMS combined in one bundle {packages.length ? `\u2014 ${packages.length} live offers from ${formatGHC(Math.min(...packages.map((p) => p.priceMinor)))}` : "\u2014 live prices load with this page"}. Ordered through {storeName} and completed by the DataGHmart team.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => setOpen(true)}
            disabled={!packages.length}
            className="btn-outline btn-sm"
          >
            View live prices
          </button>
          <a href={orderUrl} target="_blank" rel="noopener noreferrer" className="btn-gold btn-sm">Order on WhatsApp</a>
        </div>
      </div>

      {open ? (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-brand-navy/60 p-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <section role="dialog" aria-modal="true" aria-labelledby="store-mashup-title" className="w-full max-w-md rounded-3xl border border-brand-gold/30 bg-white p-6 shadow-2xl sm:p-8">
            <span className="chip bg-brand-goldLight text-brand-navy">MTN MashUp</span>
            <h2 id="store-mashup-title" className="mt-4 text-2xl font-extrabold text-brand-navy">Live MashUp packages</h2>
            <p className="mt-3 text-sm leading-relaxed text-brand-muted">
              Current prices from the supplier store. Order on WhatsApp and {storeName} completes it for you.
            </p>
            {packages.length ? (
              <div className="nice-scroll mt-5 grid max-h-[42vh] grid-cols-1 gap-3 overflow-y-auto pr-1 sm:grid-cols-2">
                {packages.map((offer) => (
                  <div key={`${offer.title}-${offer.priceMinor}`} className="rounded-2xl border border-brand-line bg-brand-mist p-4">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-extrabold text-brand-navy">{offer.title}</p>
                      <span className="shrink-0 text-sm font-extrabold text-brand-goldHover">{formatGHC(offer.priceMinor)}</span>
                    </div>
                    <p className="mt-2 text-xs leading-relaxed text-brand-muted">
                      {offer.dataMb >= 1024 ? `${(offer.dataMb / 1024).toFixed(2)} GB` : `${offer.dataMb} MB`} data \u00b7 {offer.onnetMinutes} MTN mins \u00b7 {offer.offnetMinutes} other-network mins \u00b7 {offer.sms} SMS \u00b7 {offer.validityDays} days
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-5 rounded-xl bg-brand-mist p-4 text-sm text-brand-muted">MashUp prices are temporarily unavailable. Standard bundles below are still available.</p>
            )}
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <a className="btn-gold flex-1" href={orderUrl} target="_blank" rel="noreferrer">Order on WhatsApp</a>
              <button type="button" className="btn-outline flex-1" onClick={() => setOpen(false)}>Close</button>
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}
