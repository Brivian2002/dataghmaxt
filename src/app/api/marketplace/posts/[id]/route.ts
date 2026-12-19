import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { deleteOwnedPost, fetchOwnedPost, updateOwnedPost } from "@/lib/marketplace";

async function allowedScope(user: { id: string; role: string }) {
  if (user.role === "admin" || user.role === "super_admin") return "main";
  if (user.role !== "reseller") return null;
  const reseller = await db.reseller.findUnique({ where: { userId: user.id }, select: { username: true } });
  return reseller?.username.toLowerCase().replace(/[^a-z0-9_-]/g, "") ?? null;
}

async function authorize(id: string) {
  const user = await getSessionUser();
  if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const scope = await allowedScope(user);
  if (!scope) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const post = await fetchOwnedPost(id, scope);
  if (!post) return { error: NextResponse.json({ error: "Post not found" }, { status: 404 }) };
  return { scope, post };
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await authorize(id);
  if ("error" in auth) return auth.error;
  const body = (await req.json().catch(() => ({}))) as { title?: string; description?: string; author?: string; imageUrl?: string; price?: string; whatsapp?: string };
  const kind = auth.post.kind === "blog" ? "blog" : "marketplace";
  const title = body.title?.trim() ?? "";
  const description = body.description?.trim() ?? "";
  if (title.length < 3 || title.length > 120 || description.length < 3 || description.length > 6000) return NextResponse.json({ error: "Enter a valid title and description." }, { status: 422 });
  if (kind === "marketplace" && (!body.price?.trim() || !body.whatsapp?.trim())) return NextResponse.json({ error: "Price and seller WhatsApp are required for products." }, { status: 422 });
  if (body.imageUrl?.trim()) {
    try { if (new URL(body.imageUrl).protocol !== "https:") throw new Error("https required"); }
    catch { return NextResponse.json({ error: "Enter a valid HTTPS image URL." }, { status: 422 }); }
  }
  const post = await updateOwnedPost(id, auth.scope, { title, kind, description, author: body.author, imageUrl: body.imageUrl, price: body.price, whatsapp: body.whatsapp });
  return post ? NextResponse.json({ ok: true, post }) : NextResponse.json({ error: "Could not update post." }, { status: 503 });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const auth = await authorize(id);
  if ("error" in auth) return auth.error;
  return (await deleteOwnedPost(id, auth.scope)) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Could not delete post." }, { status: 503 });
}
