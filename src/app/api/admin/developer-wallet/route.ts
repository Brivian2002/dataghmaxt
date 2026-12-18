import { withAuth, ok, err } from "@/lib/api";
import { developerBalance } from "@/lib/datamart";

function pickAmount(value: unknown, keys: string[]): number | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  for (const key of keys) {
    const candidate = row[key];
    if (typeof candidate === "number" && Number.isFinite(candidate)) return candidate;
    if (typeof candidate === "string" && candidate.trim() && Number.isFinite(Number(candidate))) return Number(candidate);
  }
  for (const key of ["data", "wallet", "account", "summary"]) {
    const nested = pickAmount(row[key], keys);
    if (nested !== null) return nested;
  }
  return null;
}

export const GET = withAuth(async () => {
  const result = await developerBalance();
  if (!result.ok) return err(result.message ?? "DataMart API balance is unavailable", result.httpStatus && result.httpStatus >= 400 ? 502 : 503, result.code ?? "upstream_unavailable");
  const response = result.data as unknown;
  return ok({
    checkedAt: new Date().toISOString(),
    walletBalance: pickAmount(response, ["balance", "walletBalance", "developerBalance", "availableBalance"]),
    withdrawableBalance: pickAmount(response, ["withdrawableBalance", "withdrawable", "earningsAvailable", "availableEarnings", "availableForWithdrawal"]),
    currency: "GHS",
  });
}, ["super_admin", "admin"]);
