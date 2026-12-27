export function isStockUnavailableMessage(message: string): boolean {
  const patterns = [
    /\bout[\s-]+of[\s-]+stock\b/i,
    /\bsold[\s-]+out\b/i,
    /\binsufficient\s+(?:stock|inventory)\b/i,
    /\bno\s+(?:stock|inventory)\b/i,
    /\b(?:stock|inventory)\s+(?:is\s+)?(?:unavailable|not available)\b/i,
    /\b(?:product|bundle|offer)\s+(?:is\s+)?(?:unavailable|not available)\b/i,
  ];
  return patterns.some((pattern) => pattern.test(message));
}

export function unavailableBundleMessage(network: string): string {
  if (network === "MTN" || network === "AIRTELTIGO") return "Out of stock";
  return "This bundle is currently unavailable. Please choose another offer or check back soon.";
}

export function checkoutInitializationFailure(message: string): {
  error: string;
  status: number;
  code: string;
} {
  if (isStockUnavailableMessage(message)) {
    return { error: "Out of stock", status: 409, code: "bundle_out_of_stock" };
  }

  return {
    error: "We couldn't open secure checkout just now. Please try again shortly.",
    status: 502,
    code: "checkout_unavailable",
  };
}
