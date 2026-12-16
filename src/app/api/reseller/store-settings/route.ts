import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { resellerForbidden } from "@/lib/reseller";
import { writeAudit } from "@/lib/audit";
import { normalizeGhanaPhone } from "@/lib/phone";

/**
 * GET|PATCH /api/reseller/store-settings
 * White-label store identity: name, URL slug, logo, tagline, about,
 * WhatsApp and support phone. The dashboard and the public storefront at
 * /<username> render THESE values - not the DataGHmart brand.
 */

const RESERVED_USERNAMES = new Set([
  "admin", "reseller", "buy", "track", "about", "contact", "login", "register",
  "orders", "pay", "api", "auth", "checkout", "webhooks", "cron",
  "products", "public", "static", "favicon.ico", "logo.jpg", "_next", "robots.txt", "sitemap.xml",
]);
const USERNAME_RE = /^[a-z0-9](?:[a-z0-9-]{1,28})[a-z0-9]$/;

async function editableReseller(userId: string) {
  const reseller = await db.reseller.findUnique({ where: { userId } });
  return reseller && ["active", "pending"].includes(reseller.status) ? reseller : null;
}

function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "S";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

export const GET = withAuth(async (_req, { user }) => {
  const reseller = await editableReseller(user.id);
  if (!reseller) return resellerForbidden();
  const name = reseller.storeName ?? `@${reseller.username}`;
  return ok({
    reseller,
    initials: name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "S",
    storefrontUrl: `/${reseller.username}`,
  });
}, ["reseller"]);

export const PATCH = withAuth(async (req: NextRequest, { user }) => {
  const reseller = await editableReseller(user.id);
  if (!reseller) return resellerForbidden();

  const body = await readJson<{
    storeName?: string;
    username?: string;
    storeTagline?: string;
    storeWhatsApp?: string;
    storeLogoUrl?: string;
    storeAbout?: string;
    storeSupportPhone?: string;
  }>(req);

  const data: Record<string, string | null> = {};

  if (body.storeName !== undefined) {
    const name = body.storeName.trim();
    if (name.length < 2 || name.length > 60) return err("Store name must be 2-60 characters", 422, "invalid_store_name");
    data.storeName = name;
  }

  if (body.username !== undefined) {
    const slug = body.username.trim().toLowerCase();
    if (slug !== reseller.username) {
      if (!USERNAME_RE.test(slug)) return err("Store URL must be 3-30 lowercase letters, numbers or hyphens", 422, "invalid_username");
      if (RESERVED_USERNAMES.has(slug)) return err("That store URL is reserved - choose another", 422, "username_reserved");
      const taken = await db.reseller.findUnique({ where: { username: slug } });
      if (taken && taken.id !== reseller.id) return err("That store URL is already taken", 409, "username_taken");
      data.username = slug;
    }
  }

  if (body.storeTagline !== undefined) {
    const tagline = body.storeTagline.trim();
    data.storeTagline = tagline ? tagline.slice(0, 160) : null;
  }
  if (body.storeAbout !== undefined) {
    const about = body.storeAbout.trim();
    data.storeAbout = about ? about.slice(0, 600) : null;
  }
  if (body.storeWhatsApp !== undefined) {
    const raw = body.storeWhatsApp.trim();
    const normalized = raw ? normalizeGhanaPhone(raw) : null;
    if (raw && !normalized) return err("Enter a valid Ghana mobile number (e.g. 024 123 4567 or +233 24 123 4567)", 422, "invalid_whatsapp");
    data.storeWhatsApp = normalized;
  }
  if (body.storeSupportPhone !== undefined) {
    const raw = body.storeSupportPhone.trim();
    const normalized = raw ? normalizeGhanaPhone(raw) : null;
    if (raw && !normalized) return err("Enter a valid Ghana mobile number (e.g. 024 123 4567 or +233 24 123 4567)", 422, "invalid_support_phone");
    data.storeSupportPhone = normalized;
  }
  if (body.storeLogoUrl !== undefined) {
    const logo = body.storeLogoUrl.trim();
    if (logo && !/^https:\/\/[^\s]+\.(png|jpe?g|webp|gif|svg)(\?[^\s]*)?$/i.test(logo)) {
      return err("Logo must be an https image URL ending in .png, .jpg, .webp, .gif or .svg", 422, "invalid_logo_url");
    }
    data.storeLogoUrl = logo || null;
  }

  const updated = await db.reseller.update({ where: { id: reseller.id }, data });
  await writeAudit({
    actorId: user.id,
    action: "reseller.store_settings",
    entityType: "reseller",
    entityId: reseller.id,
    oldValue: { username: reseller.username, storeName: reseller.storeName },
    newValue: { username: updated.username, storeName: updated.storeName },
  });
  return ok({ reseller: updated, initials: initialsOf(updated.storeName ?? updated.username) });
}, ["reseller"]);
