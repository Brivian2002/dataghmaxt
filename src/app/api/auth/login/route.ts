import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { createSessionCookie, verifyPassword, type Role } from "@/lib/auth";
import { err, ok, readJson } from "@/lib/api";

export async function POST(req: NextRequest) {
  try {
    const body = await readJson<{ email?: string; password?: string }>(req);
    const email = (body.email ?? "").trim().toLowerCase();
    const password = body.password ?? "";
    if (!email || !password) return err("Email and password are required");

    const user = await db.user.findUnique({ where: { email } });
    if (!user || user.status !== "active" || !verifyPassword(password, user.passwordHash)) {
      return err("Invalid email or password", 401);
    }

    await createSessionCookie(user.id, user.role as Role);
    return ok({ id: user.id, email: user.email, role: user.role });
  } catch (e) {
    console.error("[login]", e instanceof Error ? e.message : e);
    return err("Login failed", 500);
  }
}
