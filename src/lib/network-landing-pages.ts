export const NETWORK_LANDING_PAGES = [
  {
    slug: "mtn",
    code: "MTN",
    name: "MTN",
    title: "Buy MTN Data Bundles in Ghana",
    description: "Compare current MTN data bundle sizes and prices in Ghana cedis. Check live availability and buy MTN data online with guest checkout and mobile money or card.",
  },
  {
    slug: "telecel",
    code: "TELECEL",
    name: "Telecel",
    title: "Buy Telecel Data Bundles in Ghana",
    description: "Compare current Telecel data bundle sizes and prices in Ghana cedis. Check live availability and buy Telecel data online with guest checkout and mobile money or card.",
  },
  {
    slug: "airteltigo",
    code: "AIRTELTIGO",
    name: "AirtelTigo",
    title: "Buy AirtelTigo Data Bundles in Ghana",
    description: "Compare current AirtelTigo data bundle sizes and prices in Ghana cedis. Check live availability and buy AirtelTigo data online with guest checkout and mobile money or card.",
  },
] as const;

export type NetworkLandingPage = (typeof NETWORK_LANDING_PAGES)[number];

export function getNetworkLandingPage(slug: string): NetworkLandingPage | null {
  return NETWORK_LANDING_PAGES.find((network) => network.slug === slug) ?? null;
}
