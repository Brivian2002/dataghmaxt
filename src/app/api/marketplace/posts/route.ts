import { NextRequest, NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { fetchScopedPosts, publishBloggerPost } from "@/lib/marketplace";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || !["admin", "super_admin", "reseller"].includes(user.role)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let scope = "main";
  if (user.role === "reseller") {
    const reseller = await db.reseller.findUnique({ where: { userId: user.id }, select: { username: true } });
    if (!reseller) return NextResponse.json({ error: "Store not found" }, { status: 404 });
    scope = reseller.username.toLowerCase().replace(/[^a-z0-9_-]/g, "");
  }
  const kind = new URL(req.url).searchParams.get("kind") === "blog" ? "blog" : "marketplace";
  const posts = await fetchScopedPosts(scope, kind);
  return NextResponse.json({ posts: posts.map((post) => ({ id: post.id, title: post.title, kind: post.kind ?? kind, description: post.description ?? post.content, author: post.author ?? "", imageUrl: post.imageUrl ?? "", price: post.price ?? "", whatsapp: post.whatsapp ?? "", published: post.published, labels: post.labels ?? [] })) });
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || !["admin", "super_admin", "reseller"].includes(user.role)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { kind?: string; title?: string; author?: string; imageUrl?: string; price?: string; whatsapp?: string; description?: string };
  const kind = body.kind === "blog" ? "blog" : body.kind === "marketplace" ? "marketplace" : "";
  const title = body.title?.trim() ?? ""; const description = body.description?.trim() ?? "";
  if (!kind || title.length < 3 || title.length > 120 || description.length < 3 || description.length > 6000) return NextResponse.json({ error: "Enter a valid title and description." }, { status: 422 });
  let scope = "main";
  if (user.role === "reseller") {
    const reseller = await db.reseller.findUnique({ where: { userId: user.id }, select: { username: true } });
    if (!reseller) return NextResponse.json({ error: "Reseller store not found." }, { status: 404 });
    scope = reseller.username.toLowerCase().replace(/[^a-z0-9_-]/g, "");
  }
  if (kind === "marketplace" && (!body.price?.trim() || !body.whatsapp?.trim())) return NextResponse.json({ error: "Price and seller WhatsApp are required for products." }, { status: 422 });
  if (body.imageUrl?.trim()) {
    try { if (new URL(body.imageUrl).protocol !== "https:") throw new Error("https required"); }
    catch { return NextResponse.json({ error: "Enter a valid HTTPS image URL." }, { status: 422 }); }
  }
  const post = await publishBloggerPost({ scope, kind, title, author: body.author, imageUrl: body.imageUrl, price: body.price, whatsapp: body.whatsapp, description });
  if (!post) return NextResponse.json({ error: "Could not save this post. Check the product details and try again." }, { status: 503 });
  return NextResponse.json({ ok: true, id: post.id, url: post.url, bloggerSynced: post.bloggerSynced });
}
