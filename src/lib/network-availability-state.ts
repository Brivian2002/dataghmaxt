import { db } from "@/lib/db";
import { networkAvailabilityScopeKey } from "@/lib/network-availability";

/** Read the shared switch directly so paid-order fulfillment can fail closed. */
export async function isNetworkForcedOutOfStock(network: string): Promise<boolean> {
  const override = await db.networkAvailabilityOverride.findUnique({
    where: {
      scopeKey_network: {
        scopeKey: networkAvailabilityScopeKey(),
        network,
      },
    },
    select: { forceOutOfStock: true },
  });
  return override?.forceOutOfStock === true;
}
