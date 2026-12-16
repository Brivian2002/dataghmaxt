/**
 * Ghana phone number normalization and network detection.
 * Canonical stored format: +233XXXXXXXXX (9 national digits after country code).
 */

const NETWORK_PREFIXES: Record<string, string[]> = {
  MTN: ["24", "53", "54", "55", "59", "25"],
  TELECEL: ["20", "50"],
  AIRTELTIGO: ["26", "27", "56", "57"],
};

export const NETWORK_LABELS: Record<string, string> = {
  MTN: "MTN",
  TELECEL: "Telecel",
  AIRTELTIGO: "AirtelTigo",
};

/** Upstream DataMart network codes (section 3.2). */
export const UPSTREAM_NETWORK: Record<string, string> = {
  MTN: "YELLO",
  TELECEL: "TELECEL",
  AIRTELTIGO: "AT_PREMIUM",
};

export function normalizeGhanaPhone(input: string): string | null {
  if (typeof input !== "string" || !input.trim()) return null;
  if (!/^[\d\s()+.\-/]+$/.test(input)) return null;
  let digits = input.replace(/\D/g, "");
  if (digits.startsWith("00233")) digits = digits.slice(5);
  else if (digits.startsWith("233")) digits = digits.slice(3);
  else if (digits.startsWith("0")) digits = digits.slice(1);
  if (digits.startsWith("0")) digits = digits.slice(1); // tolerate +233 0XX... trunk-zero formatting
  if (!/^\d{9}$/.test(digits)) return null;
  if (!Object.values(NETWORK_PREFIXES).flat().includes(digits.slice(0, 2))) return null;
  return `+233${digits}`;
}

export function detectNetwork(normalizedPhone: string): string | null {
  const prefix = normalizedPhone.replace("+233", "").slice(0, 2);
  for (const [network, prefixes] of Object.entries(NETWORK_PREFIXES)) {
    if (prefixes.includes(prefix)) return network;
  }
  return null;
}

export function maskPhone(normalizedPhone: string): string {
  const head = normalizedPhone.slice(0, 6); // +23324
  const tail = normalizedPhone.slice(-3);
  return `${head}••••${tail}`;
}
