import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Please check the form and try again." }, { status: 400 }); }
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Please check the form and try again." }, { status: 400 });

  const values = body as Record<string, unknown>;
  // Quietly accept automated honeypot submissions without storing their data.
  if (typeof values.website === "string" && values.website.trim()) return NextResponse.json({ ok: true });

  const email = typeof values.email === "string" ? values.email.trim().toLowerCase() : "";
  const scope = typeof values.scope === "string" ? values.scope.trim().toLowerCase() : "";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }
  if (scope !== "main" && !/^[a-z0-9-]{1,40}$/.test(scope)) {
    return NextResponse.json({ error: "This journal is not available to follow." }, { status: 400 });
  }
  if (scope !== "main") {
    const reseller = await db.reseller.findFirst({
      where: { username: scope, status: "active", user: { status: "active" } },
      select: { id: true },
    });
    if (!reseller) return NextResponse.json({ error: "This journal is not available to follow." }, { status: 404 });
  }

  await db.blogSubscriber.upsert({
    where: { scope_email: { scope, email } },
    create: { scope, email },
    update: {},
  });
  return NextResponse.json({ ok: true });
}
