import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";
export async function GET(req: NextRequest) {
  const postId = new URL(req.url).searchParams.get("postId")?.trim();
  if (!postId) return NextResponse.json({ replies: [] });
  const replies = await db.communityReply.findMany({ where: { postId }, orderBy: { createdAt: "asc" }, take: 50, select: { id: true, message: true, displayName: true, createdAt: true } });
  return NextResponse.json({ replies });
}
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { postId?: string; storeScope?: string; message?: string };
  const postId = body.postId?.trim() ?? ""; const message = body.message?.trim() ?? ""; const storeScope = body.storeScope?.trim().slice(0, 80) || "main";
  if (!postId || message.length < 2 || message.length > 1000) return NextResponse.json({ error: "Write a reply between 2 and 1000 characters." }, { status: 422 });
  const reply = await db.communityReply.create({ data: { postId, storeScope, message, displayName: "Community member" }, select: { id: true, message: true, displayName: true, createdAt: true } });
  return NextResponse.json({ reply }, { status: 201 });
}
