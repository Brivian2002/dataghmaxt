import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSessionUser();
  if (!user || (user.role !== "admin" && user.role !== "super_admin")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const config = await db.marketplaceConfig.findUnique({ where: { id: "default" } });
  return NextResponse.json({ enabled: config?.enabled === true, bloggerConfigured: Boolean(process.env.BLOGGER_BLOG_ID && process.env.BLOGGER_API_KEY) });
}

export async function PATCH(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || (user.role !== "admin" && user.role !== "super_admin")) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { enabled?: boolean };
  if (typeof body.enabled !== "boolean") return NextResponse.json({ error: "enabled must be boolean" }, { status: 422 });
  const config = await db.marketplaceConfig.upsert({ where: { id: "default" }, create: { id: "default", enabled: body.enabled }, update: { enabled: body.enabled } });
  return NextResponse.json({ enabled: config.enabled });
}
