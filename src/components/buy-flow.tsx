"use client";

import { useId, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { formatGHC } from "@/lib/money";
import { NetworkDot } from "@/components/ui";
import type { MashupPackage } from "@/lib/current-store";
import { reviewActionState } from "@/lib/buy-flow-state";

interface ProductLite {
  sku: string;
  network: string;
  capacityGb: number;
  displayName: string;
  priceMinor: number;
}

const STEP_LABELS = ["Network", "Bundle", "Details", "Pay"];

const NETWORK_ORDER = ["MTN", "TELECEL", "AIRTELTIGO"];
const NETWORK_NAMES: Record<string, string> = { MTN: "MTN", TELECEL: "Telecel", AIRTELTIGO: "AirtelTigo" };

export function BuyFlow({
  products,
  mashupPackages = [],
  lockedResellerCode,
  lockedStoreName,
  allowUrlResellerCode = true,
  initialSku,
  initialMashupDataMb,
  compact = false,
  storefrontModal = false,
  onClose,
  onPickBundle,
}: {
  products: ProductLite[];
  /** Live MTN MashUp offers from the DataMart feed (synced fallback included). */
  mashupPackages?: MashupPackage[];
  /** Storefront attribution: set on /<username> storefronts, hidden from the customer. */
  lockedResellerCode?: string;
  lockedStoreName?: string;
  /** Disable `?via=` attribution on the main DataGHmart storefront. */
  allowUrlResellerCode?: boolean;
  initialSku?: string;
  initialMashupDataMb?: number;
  compact?: boolean;
  storefrontModal?: boolean;
  onClose?: () => void;
  onPickBundle?: (sku: string) => void;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const fieldId = useId();
  const preSku = initialSku || params.get("sku") || "";
  const preNetwork = params.get("network") ?? "";
  const preMashupMb = initialMashupDataMb ?? Number(params.get("mashup") ?? "");
  const viaUrl = params.get("via") ?? "";

  const preMashup = Number.isFinite(preMashupMb) && preMashupMb > 0 ? mashupPackages.find((p) => p.dataMb === preMashupMb) ?? null : null;
  const resellerCode = lockedResellerCode || (allowUrlResellerCode ? viaUrl : "") || undefined;

  const [step, setStep] = useState(preMashup ? 3 : preSku ? 3 : preNetwork ? 2 : 1);
  const [network, setNetwork] = useState(
    preMashup ? "MTN" : preSku ? products.find((p) => p.sku === preSku)?.network ?? "MTN" : preNetwork || "MTN"
  );
  const [sku, setSku] = useState(preSku);
  const [mashup, setMashup] = useState<MashupPackage | null>(preMashup);
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [receiptEmail, setReceiptEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quote, setQuote] = useState<{ quoteId: string; sellingPriceMinor: number } | null>(null);
  const [bundleUnavailable, setBundleUnavailable] = useState(false);
  const [verification, setVerification] = useState<{ firstTime: boolean; validationWindow: string; recommendation: string; orderCount: number } | null>(null);

  const bundles = useMemo(() => products.filter((p) => p.network === network), [products, network]);
  const selected = products.find((p) => p.sku === sku) ?? null;
  const oneGbBundle = bundles.find((p) => p.capacityGb === 1);
  const reviewAction = reviewActionState({
    bundleUnavailable,
    busy,
    phoneLength: phone.length,
    hasSelection: Boolean(mashup || selected),
    compact,
    priceLabel: formatGHC(mashup?.priceMinor ?? selected?.priceMinor ?? 0),
  });

  function pickNetwork(n: string) {
    setNetwork(n);
    setSku("");
    setMashup(null);
    setQuote(null);
    setBundleUnavailable(false);
    setVerification(null);
    setError(null);
    setStep(2);
  }

  /** MashUp behaves like a fourth network (same display as MTN/Telecel/AT). */
  function pickMashupNetwork() {
    setNetwork("MASHUP");
    setSku("");
    setMashup(null);
    setQuote(null);
    setBundleUnavailable(false);
    setVerification(null);
    setError(null);
    setStep(2);
  }

  function pickMashup(offer: MashupPackage) {
    setMashup(offer);
    setSku("");
    setQuote(null);
    setBundleUnavailable(false);
    setVerification(null);
    setError(null);
    setNetwork("MTN");
    setStep(3);
  }

  function pickBundle(s: string) {
    setSku(s);
    setMashup(null);
    setQuote(null);
    setBundleUnavailable(false);
    setVerification(null);
    setError(null);
    setStep(3);
  }

  async function checkRecipientNumber() {
    const check = await fetch("/api/number-check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone }), cache: "no-store" });
    const checkData = await check.json();
    if (!check.ok) { setError(checkData.error ?? "Could not verify the recipient number"); return false; }
    setVerification(checkData);
    return true;
  }

  async function checkNumber() {
    setError(null);
    setBusy(true);
    try {
      await checkRecipientNumber();
    } catch {
      setError("Could not check the number. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function validateAndQuote() {
    setError(null);
    if (mashup && receiptEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(receiptEmail.trim())) {
      setError("Enter a valid email address for your receipt, or leave it blank.");
      return;
    }
    setBusy(true);
    try {
      if (!(await checkRecipientNumber())) return;
      // MashUp flow: no platform quote - the summary uses the live offer price.
      if (mashup) {
        setStep(4);
        return;
      }
      const res = await fetch("/api/checkout/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sku, phone, resellerCode }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === "bundle_unavailable" || data.code === "bundle_out_of_stock") {
          setBundleUnavailable(true);
          setVerification(null);
          setQuote(null);
          setStep(3);
          return;
        }
        setError(data.error ?? "Could not validate the recipient number");
        return;
      }
      setQuote({ quoteId: data.quoteId, sellingPriceMinor: data.sellingPriceMinor });
      setStep(4);
    } catch {
      setError("Could not check the number or price. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function pay() {
    setError(null);
    const useDataMatSeparateTab = !mashup && !resellerCode;
    let checkoutTab: Window | null = null;
    let checkoutTabOpened = false;
    if (useDataMatSeparateTab) {
      checkoutTab = window.open("about:blank", "_blank");
      if (!checkoutTab) {
        setError("Allow pop-ups for DataGHmart to open the secure checkout in a separate tab, then try again.");
        return;
      }
      checkoutTab.opener = null;
    }
    setBusy(true);
    try {
      if (mashup) {
        // MTN MashUp: platform Paystack hosted checkout, dispatch via the
        // developer API after payment confirmation. No WhatsApp ordering.
        const resM = await fetch("/api/checkout/mashup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            dataMb: mashup.dataMb,
            phone,
            recipientName: name.trim() || undefined,
            receiptEmail: receiptEmail.trim() || undefined,
            resellerCode,
          }),
        });
        const dataM = await resM.json();
        if (!resM.ok) {
          if (dataM.code === "bundle_unavailable" || dataM.code === "bundle_out_of_stock") {
            setBundleUnavailable(true);
            setVerification(null);
            setStep(3);
            if (checkoutTab && !checkoutTab.closed) checkoutTab.close();
            return;
          }
          setError(dataM.error ?? "MashUp checkout could not be created");
          return;
        }
        window.location.href = dataM.checkoutUrl;
        return;
      }
      const res = await fetch("/api/checkout/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          quoteId: quote!.quoteId,
          phone,
          recipientName: name.trim() || undefined,
          resellerCode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.code === "bundle_unavailable" || data.code === "bundle_out_of_stock") {
          setBundleUnavailable(true);
          setVerification(null);
          setQuote(null);
          setStep(3);
          if (checkoutTab && !checkoutTab.closed) checkoutTab.close();
          return;
        }
        setError(data.error ?? "Checkout could not be created");
        return;
      }
      // The hosted checkout owns the payment session; delivery is triggered by
      // the supplier webhook after payment confirmation.
      if (data.provider === "datamart_store" || data.provider === "datamart_store_paystack") {
        if (!data.reference) {
          setError("The order reference was not returned. Please contact DataGHmart before retrying.");
          return;
        }
        if (checkoutTab && !checkoutTab.closed) {
          checkoutTab.location.replace(data.checkoutUrl);
          checkoutTabOpened = true;
        }
        window.location.assign(`/orders/${encodeURIComponent(data.reference)}`);
        return;
      }
      checkoutTab?.close();
      window.location.href = data.checkoutUrl;
    } catch {
      setError("Checkout could not be created. Please try again.");
    } finally {
      if (checkoutTab && !checkoutTabOpened && !checkoutTab.closed) checkoutTab.close();
      setBusy(false);
    }
  }

  return (
    <div className={compact ? `w-full ${storefrontModal ? "storefront-modal-checkout" : "storefront-bundle-checkout"}` : "grid gap-8 lg:grid-cols-[1fr_320px]"}>
      <div>
        {/* Stepper */}
        {!compact ? <ol className="mb-8 flex items-center gap-2">
          {STEP_LABELS.map((label, i) => {
            const n = i + 1;
            const state = n < step ? "done" : n === step ? "active" : "todo";
            return (
              <li key={label} className="flex flex-1 items-center gap-2">
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${
                    state === "done"
                      ? "bg-brand-success text-white"
                      : state === "active"
                        ? "bg-gradient-to-br from-brand-yellow to-brand-gold text-white shadow-pop"
                        : "bg-white border border-brand-line text-brand-muted"
                  }`}
                >
                  {state === "done" ? <CheckGlyph /> : n}
                </span>
                <span className={`hidden text-xs font-bold sm:inline ${state === "todo" ? "text-brand-muted" : "text-brand-navy"}`}>{label}</span>
                {n < STEP_LABELS.length ? <span className={`h-0.5 flex-1 rounded ${n < step ? "bg-brand-success" : "bg-brand-line"}`} /> : null}
              </li>
            );
          })}
        </ol> : null}

        {error ? (
          <div className="mb-6 rounded-xl border border-brand-danger/40 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</div>
        ) : null}
        {bundleUnavailable ? (
          <div role="status" className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <span>We couldn&apos;t confirm this offer is available right now. Refresh the offers before trying again.</span>
            <button type="button" onClick={() => window.location.reload()} className="rounded-lg border border-amber-700/30 px-3 py-2 font-bold hover:bg-amber-100">Refresh offers</button>
          </div>
        ) : null}

        {step === 1 ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {NETWORK_ORDER.map((n) => (
              <button key={n} onClick={() => pickNetwork(n)} className="card p-6 text-left transition-transform hover:-translate-y-0.5 hover:border-brand-gold">
                <NetworkDot network={n} />
                <p className="mt-3 font-extrabold text-brand-navy">{NETWORK_NAMES[n]}</p>
                <p className="mt-1 text-sm text-brand-muted">{products.filter((p) => p.network === n).length} bundles available</p>
              </button>
            ))}
            {mashupPackages.length ? (
              <button onClick={pickMashupNetwork} className="card border-brand-gold/40 p-6 text-left transition-transform hover:-translate-y-0.5 hover:border-brand-gold">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-gold text-[10px] font-extrabold text-white">M+</span>
                <p className="mt-3 font-extrabold text-brand-navy">MTN MashUp</p>
                <p className="mt-1 text-sm text-brand-muted">{mashupPackages.length} data + minutes combos</p>
              </button>
            ) : null}
          </div>
        ) : null}

        {step === 2 && network === "MASHUP" ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {mashupPackages.map((offer) => (
              <button key={`mashup-${offer.dataMb}`} onClick={() => pickMashup(offer)} className="card border-brand-gold/40 p-5 text-left transition-transform hover:-translate-y-0.5 hover:border-brand-gold">
                <div className="flex items-center justify-between">
                  <span className="text-base font-extrabold text-brand-navy">{offer.title}</span>
                  <span className="chip bg-brand-gold/15 text-brand-goldHover">MashUp</span>
                </div>
                <p className="mt-2 text-lg font-extrabold text-brand-goldHover">{formatGHC(offer.priceMinor)}</p>
                <p className="mt-1 text-xs leading-relaxed text-brand-muted">
                  {offer.dataMb >= 1024 ? `${(offer.dataMb / 1024).toFixed(2)} GB` : `${offer.dataMb} MB`} · {offer.onnetMinutes} MTN mins · {offer.offnetMinutes} other mins · {offer.sms} SMS · {offer.validityDays} days
                </p>
              </button>
            ))}
            <button onClick={() => setStep(1)} className="btn-outline col-span-full sm:col-span-1">Change selection</button>
          </div>
        ) : null}

        {step === 2 && network !== "MASHUP" ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            {bundles.map((b) => (
              <button key={b.sku} onClick={() => pickBundle(b.sku)} className="card p-5 text-left transition-transform hover:-translate-y-0.5 hover:border-brand-gold">
                <div className="flex items-center justify-between">
                  <span className="text-xl font-extrabold text-brand-navy">{b.capacityGb}GB</span>
                  <NetworkDot network={b.network} />
                </div>
                <p className="mt-2 text-lg font-extrabold text-brand-goldHover">{formatGHC(b.priceMinor)}</p>
                <span className="chip mt-2 bg-brand-success/15 text-emerald-700">No Expiry</span>
              </button>
            ))}
            {network === "MTN" && mashupPackages.length ? (
              <button onClick={pickMashupNetwork} className="card col-span-full border-brand-gold/40 p-5 text-left transition-transform hover:-translate-y-0.5 hover:border-brand-gold">
                <div className="flex items-center justify-between">
                  <span className="text-base font-extrabold text-brand-navy">MTN MashUp combos</span>
                  <span className="chip bg-brand-gold/15 text-brand-goldHover">Data + minutes + SMS</span>
                </div>
                <p className="mt-1 text-xs text-brand-muted">{mashupPackages.length} packages available - view them like a separate network from the previous step.</p>
              </button>
            ) : null}
            <button onClick={() => setStep(1)} className="btn-outline col-span-full sm:col-span-1">Change network</button>
          </div>
        ) : null}

        {step === 3 ? (
          <div className={compact ? storefrontModal ? "rounded-2xl bg-white p-0 text-[#17243a]" : "rounded-2xl border border-[#e5b300] bg-[#ffcc00] p-3 text-[#17243a] sm:p-4" : "card max-w-lg p-6"}>
            {mashup && !storefrontModal ? (
              <div className="mb-5 rounded-2xl border border-brand-gold/40 bg-brand-goldLight/40 p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-extrabold text-brand-navy">{mashup.title}</p>
                  <span className="chip bg-brand-gold/15 text-brand-goldHover">MTN MashUp</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-brand-muted">
                  {mashup.dataMb >= 1024 ? `${(mashup.dataMb / 1024).toFixed(2)} GB` : `${mashup.dataMb} MB`} data · {mashup.onnetMinutes} MTN mins · {mashup.offnetMinutes} other-network mins · {mashup.sms} SMS · valid {mashup.validityDays} days
                </p>
                <p className="mt-1.5 text-xs text-brand-muted">MTN numbers only - MashUp combos do not work on Telecel or AirtelTigo lines.</p>
              </div>
            ) : null}
            {!compact ? <p className="section-eyebrow">Almost done - just two details</p> : null}
            {!storefrontModal ? <div className={compact ? "mt-0" : "mt-4"}>
              <label className="label" htmlFor={`${fieldId}-name`}>Recipient name <span className="font-medium text-brand-muted">(optional)</span></label>
              <input
                id={`${fieldId}-name`}
                className={`input ${compact ? "!border-[#e5b300] !bg-[#ffe875] !text-[#17243a] placeholder:!text-slate-600" : ""}`}
                placeholder="e.g. Ama Mensah"
                autoComplete="off"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              {!compact ? <p className="mt-1.5 text-xs text-brand-muted">Enter the recipient’s name if you know it. This is manually entered and not verified.</p> : null}
            </div> : null}
            <div className="mt-4">
              <label className="label" htmlFor={`${fieldId}-phone`}>Phone number to receive the data</label>
              <input
                id={`${fieldId}-phone`}
                className={`input ${storefrontModal ? "!border-slate-300 !bg-white !text-[#17243a] placeholder:!text-slate-400" : compact ? "!border-[#e5b300] !bg-[#ffe875] !text-[#17243a] placeholder:!text-slate-600" : ""}`}
                placeholder="e.g. 024 123 4567"
                inputMode="tel"
                autoFocus={storefrontModal}
                value={phone}
                onChange={(e) => { setPhone(e.target.value); setVerification(null); }}
              />
              {!compact ? <p className="mt-1.5 text-xs text-brand-muted">{mashup ? "The MTN number that should get the MashUp combo." : "The MTN, Telecel or AirtelTigo number that should get the bundle."}</p> : null}
              {verification && !bundleUnavailable ? <div className={`mt-3 rounded-xl border px-3 py-2.5 text-xs ${verification.firstTime ? "border-amber-300/50 bg-amber-50 text-amber-900" : "border-emerald-300/50 bg-emerald-50 text-emerald-800"}`}><p className="font-bold">{verification.firstTime ? "New recipient number" : "Recognized recipient"} · {verification.orderCount} previous orders</p><p className="mt-1">{verification.validationWindow}</p><p className="mt-1 font-semibold">{verification.recommendation}</p></div> : null}
            </div>
            {mashup ? <div className="mt-4">
              <label className="label" htmlFor={`${fieldId}-email`}>Email for your receipt <span className="font-medium normal-case tracking-normal">(optional)</span></label>
              <input id={`${fieldId}-email`} className={`input ${storefrontModal ? "!border-slate-300 !bg-white !text-[#17243a] placeholder:!text-slate-400" : compact ? "!border-[#e5b300] !bg-[#ffe875] !text-[#17243a] placeholder:!text-slate-600" : ""}`} type="email" inputMode="email" autoComplete="email" placeholder="you@example.com" value={receiptEmail} onChange={(e) => setReceiptEmail(e.target.value)} />
            </div> : null}
            {/* First-timer guidance */}
            {!compact ? <details open className="mt-5 rounded-xl border border-brand-gold/40 bg-brand-goldLight/40 p-4">
              <summary className="cursor-pointer text-sm font-bold text-brand-navy">First time buying data here?</summary>
              <ul className="mt-2 space-y-1.5 text-sm leading-relaxed text-brand-muted">
                <li>1. Check the number well - data cannot be reversed once delivered.</li>
                <li>2. New or unfamiliar number? Start with the smallest 1GB bundle to confirm delivery first.</li>
                <li>3. Pay by mobile money or card - delivery usually starts within minutes.</li>
                <li>4. Save the tracking reference you get after payment and follow it on the Track Order page.</li>
              </ul>
              {oneGbBundle && selected?.capacityGb !== 1 && !mashup ? (
                <button type="button" onClick={() => onPickBundle ? onPickBundle(oneGbBundle.sku) : pickBundle(oneGbBundle.sku)} className="mt-3 text-sm font-bold text-brand-goldHover underline underline-offset-4">
                  Switch to 1GB ({formatGHC(oneGbBundle.priceMinor)})
                </button>
              ) : null}
            </details> : null}

            {lockedResellerCode && !compact ? (
              <p className="mt-4 inline-flex items-center gap-2 rounded-xl border border-brand-gold/40 bg-brand-gold/10 px-4 py-2 text-xs font-semibold text-brand-navy">
                Shopping via {lockedStoreName ?? "reseller storefront"} - credited automatically.
              </p>
            ) : null}

            <div className={compact ? "mt-4 flex flex-col gap-2" : "mt-6 flex gap-3"}>
              {!compact ? <button onClick={() => setStep(2)} className="btn-outline">Back</button> : null}
              <button
                onClick={validateAndQuote}
                disabled={reviewAction.disabled}
                className={storefrontModal || compact ? "min-h-11 flex-1 rounded-xl bg-black px-5 py-2.5 text-sm font-extrabold text-brand-gold hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60" : "btn-gold flex-1"}
              >
                {reviewAction.label}
              </button>
              {compact && !storefrontModal ? <button type="button" onClick={() => void checkNumber()} disabled={busy || phone.length < 9} className="min-h-11 rounded-xl border border-black/30 px-4 py-2.5 text-sm font-semibold text-[#17243a] hover:bg-black/5 disabled:opacity-50">Check number</button> : null}
            </div>
          </div>
        ) : null}

        {step === 4 && mashup ? (
          <div className={compact ? storefrontModal ? "rounded-2xl bg-white p-0 text-[#17243a]" : "rounded-2xl border border-[#e5b300] bg-[#ffcc00] p-3 text-[#17243a] sm:p-4" : "card max-w-lg p-6"}>
            <p className="section-eyebrow">Order summary</p>
            <div className="mt-4 space-y-3">
              <Row label="Package" value={mashup.title} />
              <Row label="Contents" value={`${mashup.dataMb >= 1024 ? `${(mashup.dataMb / 1024).toFixed(2)} GB` : `${mashup.dataMb} MB`} · ${mashup.onnetMinutes} MTN mins · ${mashup.offnetMinutes} other mins · ${mashup.sms} SMS`} />
              <Row label="Recipient" value={phone} />
              {receiptEmail.trim() ? <Row label="Receipt email" value={receiptEmail.trim()} /> : null}
              <Row label="Recipient name" value={name.trim() || "Not provided"} />
              <Row label="Validity" value={`${mashup.validityDays} days`} />
              <Row label="Payment" value="Card or mobile money via secure hosted checkout" />
              <div className="border-t border-brand-line pt-3">
                <Row label="Total" value={formatGHC(mashup.priceMinor)} strong />
              </div>
            </div>
            <div className="mt-6 flex gap-3">
              <button onClick={() => setStep(3)} className={compact ? "rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50" : "btn-outline"}>Back</button>
              <button onClick={pay} disabled={busy || bundleUnavailable} className={compact ? "min-h-11 flex-1 rounded-xl bg-black px-5 py-2.5 text-sm font-extrabold text-brand-gold hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60" : "btn-gold flex-1"}>
                {busy ? <OpeningLabel /> : `Pay ${formatGHC(mashup.priceMinor)}`}
              </button>
            </div>
            <p className="mt-4 text-xs text-brand-muted">
              Payment happens on a secure hosted checkout page — card or mobile money — and the combo is dispatched through our supplier the moment payment is confirmed. Track it live with the reference you get.
            </p>
          </div>
        ) : null}

        {step === 4 && selected && quote ? (
          <div className={compact ? "rounded-2xl border border-[#e5b300] bg-[#ffcc00] p-3 text-[#17243a] sm:p-4" : "card max-w-lg p-6"}>
            <p className="section-eyebrow">Order summary</p>
            <div className="mt-4 space-y-3">
              <Row label="Bundle" value={`${NETWORK_NAMES[selected.network]} ${selected.capacityGb}GB`} />
              <Row label="Recipient" value={phone} />
              <Row label="Recipient name" value={name.trim() || "Not provided"} />
              <Row label="Validity" value="No expiry" />
              <Row label="Payment" value="Card or mobile money via secure hosted checkout" />
              <div className="border-t border-brand-line pt-3">
                <Row label="Total" value={formatGHC(quote.sellingPriceMinor)} strong />
              </div>
            </div>
            <div className="mt-6 flex gap-3">
              <button onClick={() => setStep(3)} className={compact ? "rounded-xl border border-black/20 px-4 py-2.5 text-sm font-semibold text-[#17243a] hover:bg-black/5" : "btn-outline"}>Back</button>
              <button onClick={pay} disabled={busy || bundleUnavailable} className={compact ? "min-h-11 flex-1 rounded-xl bg-black px-5 py-2.5 text-sm font-extrabold text-brand-gold hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60" : "btn-gold flex-1"}>
                {busy ? <OpeningLabel /> : `Pay ${formatGHC(quote.sellingPriceMinor)}`}
              </button>
            </div>
            <p className="mt-4 text-xs text-brand-muted">
              {resellerCode
                ? "Payment happens on a secure hosted checkout page — card or mobile money — and delivery starts automatically once payment is confirmed."
                : "DataMat checkout opens in a separate tab. Keep this DataGHmart tab on your order tracker; the provider may redirect its own checkout tab after payment."}
            </p>
          </div>
        ) : null}
      </div>

      {/* Summary rail */}
      {!compact ? <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="card p-5">
          <p className="text-sm font-extrabold text-brand-navy">Your selection</p>
          <div className="mt-3 space-y-2 text-sm">
            <Row label="Network" value={network === "MASHUP" ? "MTN MashUp" : NETWORK_NAMES[network] ?? "—"} />
            <Row label="Bundle" value={mashup ? mashup.title : selected ? `${selected.capacityGb}GB` : "—"} />
            <Row label="Price" value={mashup ? formatGHC(mashup.priceMinor) : selected ? formatGHC(selected.priceMinor) : "—"} strong />
          </div>
          <div className="mt-4 space-y-2 border-t border-brand-line pt-4 text-xs text-brand-muted">
            <SummaryNote text="Price locked by quote snapshot" />
            <SummaryNote text="Per-store availability checked at dispatch" />
            <SummaryNote text="Delivery usually 10 min – 24 h" />
          </div>
        </div>
      </aside> : null}
    </div>
  );
}

/** Renders a real check mark without relying on JSX text escape handling. */
function CheckGlyph() {
  return <span aria-hidden="true">{"\u2713"}</span>;
}

function OpeningLabel() {
  return <span>{"Opening secure checkout\u2026"}</span>;
}

function SummaryNote({ text }: { text: string }) {
  return (
    <p className="inline-flex items-center gap-1.5">
      <span className="text-brand-success" aria-hidden="true">{"\u2713"}</span>
      <span>{text}</span>
    </p>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-sm text-brand-muted">{label}</span>
      <span className={`text-right text-sm ${strong ? "font-extrabold text-brand-navy" : "font-semibold text-brand-navy"}`}>{value}</span>
    </div>
  );
}
