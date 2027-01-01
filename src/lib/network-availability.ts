export const NETWORK_AVAILABILITY_KEYS = ["MTN", "TELECEL", "AIRTELTIGO", "MASHUP"] as const;

export type NetworkAvailabilityKey = (typeof NETWORK_AVAILABILITY_KEYS)[number];

export interface NetworkAvailabilityControl {
  network: NetworkAvailabilityKey;
  providerAvailable: boolean;
  /** Effective status shared by every storefront. */
  enabled: boolean;
  /** true means a global manual out-of-stock override is active. */
  override: boolean | null;
}

export function isNetworkAvailabilityKey(value: unknown): value is NetworkAvailabilityKey {
  return typeof value === "string" && NETWORK_AVAILABILITY_KEYS.includes(value as NetworkAvailabilityKey);
}

/** All admin and reseller storefronts use the same persisted network control. */
export function networkAvailabilityScopeKey(_resellerId?: string | null): string {
  return "global";
}

/** ON forces the network out of stock; OFF (no override) follows provider status. */
export function resolveNetworkAvailability(providerAvailable: boolean, forceOutOfStock: boolean | null | undefined): boolean {
  return forceOutOfStock === true ? false : providerAvailable;
}

/** A forced-out-of-stock switch blocks active rows too, and inactive rows always remain unavailable. */
export function isNetworkProductAvailable(
  product: { isActive: boolean; availability: "available" | "unavailable" },
  forceOutOfStock: boolean | null | undefined,
): boolean {
  if (!product.isActive || forceOutOfStock === true) return false;
  return product.availability === "available";
}
