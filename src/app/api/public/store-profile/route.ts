import { ok } from "@/lib/api";
import { fetchStoreProfile } from "@/lib/current-store";

/**
 * GET /api/public/store-profile
 * Secured store identity (name, description, logo, WhatsApp) refreshed by
 * every build sync. Reserved place for future updates - branding, widgets and
 * integrations consume this instead of hitting the upstream feed directly.
 */
export async function GET() {
  const profile = await fetchStoreProfile();
  return ok(profile ?? { storeSlug: null, message: "Store profile is syncing - check back shortly." });
}
