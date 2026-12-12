import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { createSessionCookie, hashPassword } from "@/lib/auth";
import { err, ok, readJson } from "@/lib/api";
import { normalizeGhanaPhone } from "@/lib/phone";

/** Register a customer account. Reseller code links the customer to a reseller. */
export async function POST(req: NextRequest) {
  try {
    const body = await readJson<{ email?: string; password?: string; phone?: string; resellerCode?: string }>(req);
    const email = (body.email ?? "").trim().toLowerCase();
    const password = body.password ?? "";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return err("Enter a valid email address");
    if (password.length < 8) return err("Password must be at least 8 characters");

    const normalizedPhone = body.phone ? normalizeGhanaPhone(body.phone) : null;
    if (body.phone && !normalizedPhone) return err("Enter a valid Ghana phone number (e.g. 024 123 4567)");

    const existing = await db.user.findUnique({ where: { email } });
    if (existing) return err("An account with this email already exists", 409);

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
        role: "customer",
        customer: normalizedPhone
          ? { create: { normalizedPhone, email, resellerId } }
          : undefined,
      },
      include: { customer: true },
    });

    await createSessionCookie(user.id, "customer");
    return ok({ id: user.id, email: user.email, role: user.role }, 201);
  } catch (e) {
    console.error("[register]", e instanceof Error ? e.message : e);
    return err("Registration failed", 500);
  }
}
