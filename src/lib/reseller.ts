import { db } from "@/lib/db";
import { err } from "@/lib/api";
import type { SessionUser } from "@/lib/auth";

/** Resolve the Reseller profile for the signed-in user. */
export async function requireResellerProfile(user: SessionUser) {
  if (user.role !== "reseller") return null;
  const reseller = await db.reseller.findUnique({ where: { userId: user.id } });
  if (!reseller || reseller.status !== "active") return null;
  return reseller;
}

export function resellerForbidden() {
  return err("Reseller profile not found or inactive", 403, "no_reseller_profile");
}
