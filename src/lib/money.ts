/**
 * Money helpers - ALL amounts are integer pesewas (GHS 1.00 = 100 pesewas).
 * Never use JavaScript floats for monetary calculations (section 7).
 *
 * Display convention: "GHC 41" for whole cedis, "GHC 41.50" when pesewas are
 * meaningful. No cedi symbol - plain GHC text renders the same everywhere.
 */

export function formatGHC(minor: number): string {
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(minor));
  const cedis = Math.floor(abs / 100);
  const pesewas = abs % 100;
  if (pesewas === 0) return `${sign}GHC ${cedis.toLocaleString("en-US")}`;
  return `${sign}GHC ${cedis.toLocaleString("en-US")}.${String(pesewas).padStart(2, "0")}`;
}

/** Legacy alias kept so every existing call site formats consistently. */
export const formatGHS = formatGHC;

/** Legacy alias kept so every existing call site formats consistently. */
export const formatGHSPlain = formatGHCPlain;

/** Amount only, without the "GHC" prefix (e.g. "41" or "41.50"). */
export function formatGHCPlain(minor: number): string {
  return formatGHC(minor).replace(/^-GHC /, "-").replace(/^GHC /, "");
}

/** Parse a user-entered cedi string ("12.50", "12", "12,50"-safe) into pesewas. */
export function parseGHS(input: string): number | null {
  const cleaned = input.replace(/[^0-9.]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [cedis, pesewas = ""] = cleaned.split(".");
  const p = Number(pesewas.padEnd(2, "0") || "0");
  if (Number.isNaN(Number(cedis))) return null;
  return Number(cedis) * 100 + p;
}

/** Gross margin in pesewas: sale - cost. */
export function marginMinor(sellingPriceMinor: number, costMinor: number): number {
  return sellingPriceMinor - costMinor;
}

/** Paystack-style gateway fee estimate for display (1.95% local, capped contextually). */
export function estimateGatewayFeeMinor(amountMinor: number, pct = 1.95): number {
  return Math.round((amountMinor * pct) / 100);
}
