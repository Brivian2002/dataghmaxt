export type BulkComposition = {
  storeScope: string;
  resellerId: string | null;
  amountMinor: number;
  items: Array<{ internalOrder: { sellingPriceMinor: number; resellerId: string | null } }>;
};

/** Keep an aggregate consistent with its scope before any child can dispatch. */
export function validBulkComposition(bulk: BulkComposition): boolean {
  if (bulk.items.length < 2 || bulk.items.length > 10 || !Number.isSafeInteger(bulk.amountMinor) || bulk.amountMinor <= 0) return false;
  if (bulk.storeScope === "main" ? bulk.resellerId !== null : bulk.storeScope !== "reseller" || !bulk.resellerId) return false;
  const linesMatchScope = bulk.items.every(({ internalOrder }) => internalOrder.resellerId === bulk.resellerId);
  const totalMinor = bulk.items.reduce((sum, { internalOrder }) => sum + internalOrder.sellingPriceMinor, 0);
  return linesMatchScope && Number.isSafeInteger(totalMinor) && totalMinor === bulk.amountMinor;
}
