"use client";

import { useState } from "react";
import { formatGHC } from "@/lib/money";
import type { StorefrontProduct } from "@/lib/current-store";
import { normalizeGhanaPhone } from "@/lib/phone";

type BasketLine = { id: number; sku: string; phone: string; recipientName: string };
type QuotedLine = {
  quoteId: string;
  sku: string;
  displayName: string;
  network: string;
  capacityGb: number;
  sellingPriceMinor: number;
  expiresAt: string;
};
type BulkQuote = { items: QuotedLine[]; totalMinor: number; expiresAt: string };

const MAX_LINES = 10;

export function ResellerBulkPurchase({
  products,
  resellerCode,
  storeName,
}: {
  products: StorefrontProduct[];
  resellerCode: string;
  storeName: string;
}) {
  const eligibleProducts = products.filter((product) => ["MTN", "TELECEL", "AIRTELTIGO"].includes(product.network));
  const firstSku = eligibleProducts[0]?.sku ?? "";
  const isMainStore = !resellerCode.trim();
  const [lines, setLines] = useState<BasketLine[]>([
    { id: 1, sku: firstSku, phone: "", recipientName: "" },
    { id: 2, sku: firstSku, phone: "", recipientName: "" },
  ]);
  const [pastedNumbers, setPastedNumbers] = useState("");
  const [email, setEmail] = useState("");
  const [quote, setQuote] = useState<BulkQuote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nextId, setNextId] = useState(3);

  function updateLine(id: number, field: "sku" | "phone" | "recipientName", value: string) {
    setLines((current) => current.map((line) => line.id === id ? { ...line, [field]: value } : line));
    setQuote(null);
    setError(null);
  }

  function addLine() {
    if (lines.length >= MAX_LINES) return;
    setLines((current) => [...current, { id: nextId, sku: firstSku, phone: "", recipientName: "" }]);
    setNextId((id) => id + 1);
    setQuote(null);
    setError(null);
  }

  function removeLine(id: number) {
    if (lines.length <= 2) return;
    setLines((current) => current.filter((line) => line.id !== id));
    setQuote(null);
    setError(null);
  }

  function importPastedNumbers() {
    setError(null);
    const numbers = pastedNumbers.split(/[\r\n,;]+/).map((number) => number.trim()).filter(Boolean);
    if (numbers.length < 2 || numbers.length > MAX_LINES) {
      setError(`Paste between 2 and ${MAX_LINES} recipient numbers, one per line or separated by commas.`);
      return;
    }
    const normalized = numbers.map(normalizeGhanaPhone);
    if (normalized.some((number) => !number)) {
      setError("One or more pasted entries are not valid Ghana phone numbers. Check the list and try again.");
      return;
    }
    if (new Set(normalized).size !== normalized.length) {
      setError("Each recipient must have a different phone number.");
      return;
    }
    setLines(numbers.map((phone, index) => ({ id: nextId + index, sku: firstSku, phone, recipientName: "" })));
    setNextId((id) => id + numbers.length);
    setQuote(null);
    setError(null);
  }

  async function reviewPrices() {
    setError(null);
    if (products.length === 0) {
      setError("There are no standard bundles available right now.");
      return;
    }
    if (lines.length < 2 || lines.length > MAX_LINES) {
      setError(`Choose between 2 and ${MAX_LINES} bundles.`);
      return;
    }
    if (lines.some((line) => !line.sku || !normalizeGhanaPhone(line.phone))) {
      setError("Choose a bundle and enter a valid Ghana recipient number for every line.");
      return;
    }
    const normalizedRecipients = lines.map((line) => normalizeGhanaPhone(line.phone));
    if (new Set(normalizedRecipients).size !== normalizedRecipients.length) {
      setError("Each recipient must have a different phone number.");
      return;
    }

    setBusy(true);
    try {
      const response = await fetch("/api/checkout/bulk/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeScope: isMainStore ? "main" : "reseller",
          resellerCode,
          items: lines.map((line) => ({ sku: line.sku, phone: line.phone, recipientName: line.recipientName.trim() || undefined })),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(data.error ?? "Could not price this basket. Check the numbers and try again.");
        return;
      }
      setQuote(data as BulkQuote);
    } catch {
      setError("Connection problem. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function startPayment() {
    if (!quote || busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/checkout/bulk/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeScope: isMainStore ? "main" : "reseller",
          resellerCode,
          email: email.trim() || undefined,
          items: quote.items.map((item, index) => ({ quoteId: item.quoteId, recipientName: lines[index]?.recipientName.trim() || undefined })),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.checkoutUrl) {
        if (!isMainStore || ["quote_expired", "quote_invalid", "price_changed", "supplier_unavailable"].includes(data.code)) setQuote(null);
        setError(data.error ?? "Secure checkout could not be opened. Review the basket total again before retrying.");
        return;
      }
      window.location.assign(data.checkoutUrl);
    } catch {
      if (!isMainStore) setQuote(null);
      setError("Connection interrupted. Review the basket total again before retrying.");
    } finally {
      setBusy(false);
    }
  }

  if (eligibleProducts.length === 0) {
    return <div className="card p-6 text-center text-sm text-brand-muted">There are no standard bundles available for bulk checkout right now.</div>;
  }

  const productBySku = new Map(eligibleProducts.map((product) => [product.sku, product]));

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section className="space-y-4">
        <div className="card p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="section-eyebrow">One checkout · multiple recipients</p>
              <h2 className="mt-1 text-xl font-extrabold text-brand-navy">Build your basket</h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-brand-muted">Choose 2–{MAX_LINES} standard data bundles, enter a recipient for each, then review one total before secure payment at {storeName}.</p>
            </div>
            <span className="chip bg-brand-gold/15 text-brand-goldHover">2–{MAX_LINES} items</span>
          </div>

          <div className="mt-5 rounded-2xl border border-brand-line bg-brand-cloud/60 p-4">
            <label htmlFor="bulk-recipient-import" className="block text-sm font-extrabold text-brand-navy">Paste recipient numbers</label>
            <p className="mt-1 text-xs leading-relaxed text-brand-muted">Use one number per line or separate numbers with commas. Import replaces the current rows; each starts with the first bundle, which you can change below.</p>
            <textarea id="bulk-recipient-import" className="input mt-3 min-h-24 w-full resize-y" rows={3} autoComplete="off" maxLength={300} value={pastedNumbers} onChange={(event) => setPastedNumbers(event.target.value)} placeholder={"024 123 4567\n054 987 6543"} />
            <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><span className="text-xs text-brand-muted">Maximum {MAX_LINES} unique Ghana numbers.</span><button type="button" onClick={importPastedNumbers} disabled={busy || !pastedNumbers.trim()} className="btn-outline min-h-10">Use pasted numbers</button></div>
          </div>

          <div className="mt-5 space-y-3">
            {lines.map((line, index) => {
              const selected = productBySku.get(line.sku);
              return (
                <article key={line.id} className="rounded-2xl border border-brand-line bg-brand-cloud/60 p-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <p className="text-sm font-extrabold text-brand-navy">Bundle {index + 1}</p>
                    {lines.length > 2 ? <button type="button" onClick={() => removeLine(line.id)} className="rounded-lg px-3 py-2 text-xs font-bold text-brand-danger hover:bg-red-50">Remove</button> : null}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block text-xs font-bold text-brand-navy">Bundle
                      <select className="input mt-1 w-full" value={line.sku} onChange={(event) => updateLine(line.id, "sku", event.target.value)}>
                        {eligibleProducts.map((product) => <option key={product.sku} value={product.sku}>{product.network} · {product.capacityGb}GB · {formatGHC(product.priceMinor)}</option>)}
                      </select>
                    </label>
                    <label className="block text-xs font-bold text-brand-navy">Recipient phone number
                      <input className="input mt-1 w-full" type="tel" inputMode="tel" autoComplete="tel" placeholder="024 123 4567" maxLength={20} value={line.phone} onChange={(event) => updateLine(line.id, "phone", event.target.value)} />
                    </label>
                    <label className="block text-xs font-bold text-brand-navy sm:col-span-2">Recipient name <span className="font-medium text-brand-muted">(optional)</span>
                      <input className="input mt-1 w-full" autoComplete="off" maxLength={100} placeholder="Name for your own reference" value={line.recipientName} onChange={(event) => updateLine(line.id, "recipientName", event.target.value)} />
                    </label>
                  </div>
                  {selected ? <p className="mt-3 text-xs text-brand-muted">Selected: <span className="font-semibold text-brand-navy">{selected.network} {selected.capacityGb}GB</span> · displayed price {formatGHC(selected.priceMinor)}. The final price is checked again before payment.</p> : null}
                </article>
              );
            })}
          </div>

          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <button type="button" onClick={addLine} disabled={lines.length >= MAX_LINES || busy} className="btn-outline min-h-11">Add another bundle</button>
            <span className="text-xs text-brand-muted">{lines.length} of {MAX_LINES} items</span>
          </div>

          <label className="mt-5 block text-xs font-bold text-brand-navy">Email for your payment receipt <span className="font-medium text-brand-muted">(optional)</span>
            <input className="input mt-1 w-full" type="email" autoComplete="email" maxLength={254} placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>

          {error ? <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</p> : null}
          <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            <button type="button" onClick={() => { setQuote(null); setError(null); }} disabled={!quote || busy} className="btn-outline min-h-11">Edit basket</button>
            {!quote ? <button type="button" onClick={() => void reviewPrices()} disabled={busy} className="btn-gold min-h-11 flex-1">{busy ? "Checking prices…" : "Review total"}</button> : <button type="button" onClick={() => void startPayment()} disabled={busy} className="btn-gold min-h-11 flex-1">{busy ? "Opening secure checkout…" : `Pay ${formatGHC(quote.totalMinor)}`}</button>}
          </div>
          <p className="mt-4 text-xs leading-relaxed text-brand-muted">Payment is completed on a secure hosted checkout. Delivery starts only after the payment provider confirms the full basket total.</p>
        </div>
      </section>

      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="card p-5">
          <p className="text-sm font-extrabold text-brand-navy">Basket summary</p>
          {!quote ? <p className="mt-3 text-sm text-brand-muted">Your server-checked prices and total will appear here before payment.</p> : <>
            <div className="mt-3 space-y-3">
              {quote.items.map((item, index) => <div key={item.quoteId} className="flex items-start justify-between gap-3 border-b border-brand-line pb-3 last:border-0"><div className="min-w-0"><p className="text-sm font-bold text-brand-navy">{item.network} {item.capacityGb}GB</p><p className="mt-0.5 break-all text-xs text-brand-muted">{lines[index]?.phone || "Recipient"}</p></div><span className="shrink-0 text-sm font-bold text-brand-navy">{formatGHC(item.sellingPriceMinor)}</span></div>)}
            </div>
            <div className="mt-2 flex items-center justify-between border-t border-brand-line pt-4"><span className="font-bold text-brand-navy">Total</span><span className="text-lg font-black text-brand-goldHover">{formatGHC(quote.totalMinor)}</span></div>
            <p className="mt-3 text-xs text-brand-muted">Each bundle becomes its own tracked order, all paid together.</p>
          </>}
        </div>
        <div className="mt-3 rounded-2xl border border-brand-gold/30 bg-brand-goldLight/35 p-4 text-xs leading-relaxed text-brand-muted">{isMainStore ? "One verified total covers 2–10 standard MTN, Telecel or AirtelTigo bundles; each recipient is tracked separately. MTN MashUp keeps its existing single-item checkout." : "Bulk checkout is available here for standard MTN, Telecel and AirtelTigo bundles. MTN MashUp keeps its existing single-item checkout."}</div>
      </aside>
    </div>
  );
}
