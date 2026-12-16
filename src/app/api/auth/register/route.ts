import { NextRequest } from "next/server";
import { randomInt } from "node:crypto";
import { db } from "@/lib/db";
import { createSessionCookie, hashPassword } from "@/lib/auth";
import { err, ok, readJson } from "@/lib/api";
import { normalizeGhanaPhone } from "@/lib/phone";

/**
 * Register a customer OR reseller account (spec sections 6 & 7).
 * Resellers get a public storefront at /<username> with a locked agent code
 * for attribution once the Super Admin approves the account (Part 2
 * requirement: registration approval). Pending resellers can sign in but
 * their storefront and dashboard stay gated until status becomes active.
 */

// Single-segment routes that must never be shadowed by a storefront username.
const RESERVED_USERNAMES = new Set([
  "admin", "reseller", "buy", "track", "about", "contact", "login", "register",
  "orders", "pay", "api", "auth", "checkout", "webhooks", "cron",
  "products", "public", "static", "favicon.ico", "logo.jpg", "_next", "robots.txt", "sitemap.xml",
]);

const USERNAME_RE = /^[a-z0-9](?:[a-z0-9-]{1,28})[a-z0-9]$/;

export async function POST(req: NextRequest) {
  try {
    const body = await readJson<{
      email?: string;
      password?: string;
      phone?: string;
      resellerCode?: string;
      accountType?: "customer" | "reseller";
      username?: string;
      storeName?: string;
    }>(req);
    const email = (body.email ?? "").trim().toLowerCase();
    const password = body.password ?? "";
    const accountType = body.accountType === "reseller" ? "reseller" : "customer";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return err("Enter a valid email address");
    if (password.length < 8) return err("Password must be at least 8 characters");

    const normalizedPhone = body.phone ? normalizeGhanaPhone(body.phone) : null;
    if (body.phone && !normalizedPhone) return err("Enter a valid Ghana phone number (e.g. 024 123 4567)");

    const existing = await db.user.findUnique({ where: { email } });
    if (existing) return err("An account with this email already exists", 409);

    // ------------------------------------------------ reseller storefront fields
    let username: string | null = null;
    let referralCode: string | null = null;
    if (accountType === "reseller") {
      username = (body.username ?? "").trim().toLowerCase();
      if (!USERNAME_RE.test(username)) {
        return err("Store username must be 3-30 lowercase letters, numbers or hyphens (no spaces)", 422, "invalid_username");
      }
      if (RESERVED_USERNAMES.has(username)) {
        return err("That username is reserved - please choose another", 422, "username_reserved");
      }
      const taken = await db.reseller.findUnique({ where: { username } });
      if (taken) return err("That storefront username is already taken", 409, "username_taken");

      // Agent code: readable prefix of the username + two random digits.
      referralCode = `${username.replace(/-/g, "").slice(0, 6).toUpperCase()}${randomInt(10, 100)}`;
    }

    // Optional referral linkage for customers (and resellers who were referred).
    let resellerId: string | null = null;
    if (body.resellerCode) {
      const reseller = await db.reseller.findUnique({ where: { code: body.resellerCode.trim().toUpperCase() } });
      if (!reseller || reseller.status !== "active") return err("Reseller code not recognised");
      resellerId = reseller.id;
    }

    const user = await db.user.create({
      data: {
        email,
        passwordHash: hashPassword(password),
        role: accountType,
        ...(accountType === "customer" && normalizedPhone
          ? { customer: { create: { normalizedPhone, email, resellerId } } }
          : {}),
        ...(accountType === "reseller"
          ? {
              reseller: {
                create: {
                  username: username!,
                  code: referralCode!,
                  storeName: (body.storeName ?? "").trim() || null,
                  storeTagline: null,
                  commissionBp: 500,
                  // Company system: a reseller who registers through another
                  // agent's link becomes that agent's sub-agent.
                  parentResellerId: resellerId,
                  // Registration approval (Part 2): new agents start pending;
                  // the Super Admin activates them from Admin > Agents.
                  status: "pending",
                },
              },
            }
          : {}),
      },
      include: { customer: true, reseller: true },
    });

    await createSessionCookie(user.id, accountType);
    return ok({ id: user.id, email: user.email, role: user.role, resellerStatus: accountType === "reseller" ? "pending" : null }, 201);
  } catch (e) {
    console.error("[register]", e instanceof Error ? e.message : e);
    return err("Registration failed", 500);
  }
}
