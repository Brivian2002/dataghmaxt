import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { publishMarketplacePost } from "@/lib/marketplace";

export const dynamic = "force-dynamic";

async function adminUser() {
  const user = await getSessionUser();
  return user && (user.role === "admin" || user.role === "super_admin") ? user : null;
}

export async function GET() {
  const user = await adminUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const config = await db.marketplaceConfig.findUnique({ where: { id: "default" } });
  return NextResponse.json({
    enabled: config?.enabled === true,
    bloggerConfigured: Boolean(process.env.BLOGGER_BLOG_ID && process.env.BLOGGER_API_KEY),
    bloggerPublishingConfigured: Boolean(process.env.BLOGGER_BLOG_ID && process.env.BLOGGER_ACCESS_TOKEN),
  });
}

export async function PATCH(req: NextRequest) {
  const user = await adminUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { enabled?: boolean };
  if (typeof body.enabled !== "boolean") return NextResponse.json({ error: "enabled must be boolean" }, { status: 422 });
  const config = await db.marketplaceConfig.upsert({ where: { id: "default" }, create: { id: "default", enabled: body.enabled }, update: { enabled: body.enabled } });
  return NextResponse.json({ enabled: config.enabled });
}

export async function POST(req: NextRequest) {
  const user = await adminUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as Partial<{ title: string; imageUrl: string; description: string; price: string; whatsapp: string }>;
  const input = {
    title: String(body.title ?? "").trim().slice(0, 160),
    imageUrl: String(body.imageUrl ?? "").trim(),
    description: String(body.description ?? "").trim().slice(0, 2000),
    price: String(body.price ?? "").trim().slice(0, 80),
    whatsapp: String(body.whatsapp ?? "").trim().slice(0, 40),
  };
  if (!input.title || !input.imageUrl || !input.description || !input.price || !input.whatsapp) return NextResponse.json({ error: "Title, image URL, description, price and WhatsApp are required." }, { status: 422 });
  if (!/^https:\/\//i.test(input.imageUrl)) return NextResponse.json({ error: "Product image must be an HTTPS URL." }, { status: 422 });
  if (!/^[0-9+()\s-]{7,40}$/.test(input.whatsapp)) return NextResponse.json({ error: "Enter a valid WhatsApp number." }, { status: 422 });
  try {
    const post = await publishMarketplacePost(input);
    return NextResponse.json({ ok: true, post }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not publish to Blogger.";
    const status = message.includes("BLOGGER_ACCESS_TOKEN") ? 503 : 502;
    return NextResponse.json({ error: message }, { status });
  }
}
