import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { deleteBloggerPost, fetchBloggerPost, updateBloggerPost } from "@/lib/marketplace";

async function allowedScope(user: { id: string; role: string }) {
  if (user.role === "admin" || user.role === "super_admin") return "main";
  if (user.role !== "reseller") return null;
  const reseller = await db.reseller.findUnique({ where: { userId: user.id }, select: { username: true } });
  return reseller?.username.toLowerCase().replace(/[^a-z0-9_-]/g, "") ?? null;
}

async function authorize(req: NextRequest, id: string) {
  const user = await getSessionUser(); if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const scope = await allowedScope(user); if (!scope) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const post = await fetchBloggerPost(id); if (!post || !(post.labels ?? []).includes(`store:${scope}`)) return { error: NextResponse.json({ error: "Post not found" }, { status: 404 }) };
  return { scope, post };
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const auth = await authorize(req, id); if ("error" in auth) return auth.error;
  const body = (await req.json().catch(() => ({}))) as { title?: string; content?: string };
  if (!body.title?.trim() || !body.content?.trim()) return NextResponse.json({ error: "Title and content are required." }, { status: 422 });
  const post = await updateBloggerPost(id, { title: body.title, content: body.content });
  return post ? NextResponse.json({ ok: true, post }) : NextResponse.json({ error: "Could not update post." }, { status: 503 });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params; const auth = await authorize(req, id); if ("error" in auth) return auth.error;
  return (await deleteBloggerPost(id)) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Could not delete post." }, { status: 503 });
}
