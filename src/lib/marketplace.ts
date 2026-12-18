import { db } from "@/lib/db";

export type MarketplaceScope = "main" | string;
export type MarketplaceItem = { id: string; title: string; price: string; description: string; url: string; whatsapp: string; imageUrl?: string };
export type BlogItem = { id: string; title: string; excerpt: string; content: string; url: string; published: string; labels: string[]; imageUrl?: string };
export type StorePost = { id: string; title: string; content: string; url?: string; published?: string; labels?: string[] };
const BLOGGER_BASE = "https://www.googleapis.com/blogger/v3";

type BloggerPost = StorePost;
function blogId() { return process.env.BLOGGER_BLOG_ID?.trim() ?? ""; }
function stripHtml(value: string) { return value.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim(); }
function extract(content: string, label: string) { return content.match(new RegExp(`${label}\\s*[:\\-]\\s*([^<\\n|]+)`, "i"))?.[1]?.trim() ?? ""; }
function extractImage(content: string) { return content.match(/(?:image|photo|imageurl)\s*[:\-]\s*(https?:\/\/\S+)/i)?.[1]?.trim(); }
export function postHtml(content: string) {
  // Store posts are plain text. Escape before adding line breaks so public
  // storefronts never interpret user-authored markup as executable HTML.
  return content.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r?\n/g, "<br />");
}
function normalizeWhatsApp(raw: string) { const digits = raw.replace(/\D/g, ""); if (digits.startsWith("0")) return `233${digits.slice(1)}`; return digits.startsWith("233") ? digits : ""; }
function storeLabel(scope: MarketplaceScope) { return `store:${scope}`; }

async function accessToken(forceRefresh = false): Promise<string> {
  const direct = process.env.BLOGGER_ACCESS_TOKEN?.trim();
  if (direct && !forceRefresh) return direct;
  const refresh = process.env.BLOGGER_REFRESH_TOKEN?.trim();
  const clientId = process.env.BLOGGER_CLIENT_ID?.trim();
  const clientSecret = process.env.BLOGGER_CLIENT_SECRET?.trim();
  if (!refresh || !clientId || !clientSecret) return "";
  try {
    const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refresh, grant_type: "refresh_token" }), cache: "no-store" });
    if (!response.ok) return "";
    const result = (await response.json()) as { access_token?: string };
    return result.access_token ?? "";
  } catch { return ""; }
}

async function bloggerFetch<T>(path: string, init?: RequestInit): Promise<T | null> {
  const id = blogId(); const token = await accessToken();
  if (!id || !token) return null;
  try {
    const request = (bearer: string) => fetch(`${BLOGGER_BASE}${path}`, { ...init, headers: { Authorization: `Bearer ${bearer}`, Accept: "application/json", "Content-Type": "application/json", ...(init?.headers ?? {}) }, cache: "no-store" });
    let response = await request(token);
    if (response.status === 401 && process.env.BLOGGER_REFRESH_TOKEN && process.env.BLOGGER_CLIENT_ID && process.env.BLOGGER_CLIENT_SECRET) {
      const refreshed = await accessToken(true);
      if (refreshed && refreshed !== token) response = await request(refreshed);
    }
    if (!response.ok) return null;
    if (response.status === 204) return null;
    return (await response.json()) as T;
  } catch { return null; }
}

export async function marketplaceEnabled() {
  try { return (await db.marketplaceConfig.findUnique({ where: { id: "default" } }))?.enabled === true; } catch { return false; }
}

export async function fetchScopedPosts(scope: MarketplaceScope, kind: "marketplace" | "blog"): Promise<BloggerPost[]> {
  if (kind === "marketplace" && !(await marketplaceEnabled())) return [];
  const local = await db.storePost.findMany({ where: { scope, kind, active: true }, orderBy: { publishedAt: "desc" }, take: 50 });
  const localPosts: BloggerPost[] = local.map((post) => ({ id: post.id, title: post.title, content: `${post.imageUrl ? `Image: ${post.imageUrl}\n` : ""}${post.author ? `Author: ${post.author}\n` : ""}${kind === "marketplace" ? `Price: ${post.price ?? "Ask seller"}\nWhatsApp: ${post.whatsapp ?? ""}\n\n` : ""}${post.content}`, published: post.publishedAt.toISOString(), labels: [kind, storeLabel(scope)] }));
  // Continue to show legacy Blogger posts, but publishing no longer relies on
  // Blogger tokens being present or currently valid.
  const legacy = blogId() ? await bloggerFetch<{ items?: BloggerPost[] }>(`/blogs/${encodeURIComponent(blogId())}/posts?fetchBodies=true&maxResults=50&labels=${encodeURIComponent(kind)}`) : null;
  const legacyPosts = (legacy?.items ?? []).filter((post) => (post.labels ?? []).includes(storeLabel(scope)));
  const ids = new Set(localPosts.map((post) => post.id));
  return [...localPosts, ...legacyPosts.filter((post) => !ids.has(post.id))].slice(0, 50);
}

export async function fetchMarketplaceItems(scope: MarketplaceScope = "main"): Promise<MarketplaceItem[]> {
  const posts = await fetchScopedPosts(scope, "marketplace");
  return posts.map((post) => { const raw = post.content ?? ""; const text = stripHtml(raw); return { id: post.id, title: post.title?.trim() || "Marketplace item", price: extract(text, "price") || "Ask seller", description: (text.split(/(?:price|whatsapp|image|photo)\s*[:\-]/i)[0] || text).slice(0, 160), url: post.url || "#", whatsapp: normalizeWhatsApp(extract(text, "whatsapp")), imageUrl: extractImage(raw) }; }).filter((item) => item.whatsapp);
}

export async function fetchBlogPosts(scope: MarketplaceScope = "main"): Promise<BlogItem[]> {
  return (await fetchScopedPosts(scope, "blog")).map((post) => ({ id: post.id, title: post.title?.trim() || "Untitled post", excerpt: stripHtml(post.content ?? "").slice(0, 220), content: post.content ?? "", url: post.url || "#", published: post.published || "", labels: post.labels ?? [], imageUrl: extractImage(post.content ?? "") }));
}

export async function fetchOwnedPost(id: string, scope: MarketplaceScope) {
  const local = await db.storePost.findFirst({ where: { id, scope, active: true } });
  if (local) return { id: local.id, scope, kind: local.kind, title: local.title, content: local.content, labels: [local.kind, storeLabel(scope)] };
  const post = blogId() ? await bloggerFetch<BloggerPost>(`/blogs/${encodeURIComponent(blogId())}/posts/${encodeURIComponent(id)}?fetchBodies=true`) : null;
  return post && (post.labels ?? []).includes(storeLabel(scope)) ? { ...post, scope } : null;
}

export async function publishBloggerPost(input: { scope: MarketplaceScope; kind: "marketplace" | "blog"; title: string; price?: string; whatsapp?: string; description: string; imageUrl?: string; author?: string }) {
  const saved = await db.storePost.create({ data: {
    scope: input.scope,
    kind: input.kind,
    title: input.title.trim(),
    content: input.description.trim(),
    imageUrl: input.imageUrl?.trim() || null,
    author: input.author?.trim() || null,
    price: input.kind === "marketplace" ? input.price?.trim() || null : null,
    whatsapp: input.kind === "marketplace" ? input.whatsapp?.trim() || null : null,
  } });
  return { id: saved.id, title: saved.title, content: saved.content, url: `/${input.scope === "main" ? "" : `${encodeURIComponent(input.scope)}/`}${input.kind === "marketplace" ? "marketplace" : "blog"}`, published: saved.publishedAt.toISOString(), labels: [saved.kind, storeLabel(saved.scope)] };
}

export async function updateOwnedPost(id: string, scope: MarketplaceScope, input: { title: string; content: string }) {
  const local = await db.storePost.findFirst({ where: { id, scope, active: true } });
  if (local) return db.storePost.update({ where: { id }, data: { title: input.title.trim(), content: input.content.trim() } });
  const legacy = await fetchOwnedPost(id, scope);
  if (!legacy || !blogId()) return null;
  return bloggerFetch<BloggerPost>(`/blogs/${encodeURIComponent(blogId())}/posts/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ kind: "blogger#post", title: input.title.trim(), content: input.content.trim() }) });
}

export async function deleteOwnedPost(id: string, scope: MarketplaceScope) {
  const local = await db.storePost.findFirst({ where: { id, scope, active: true } });
  if (local) { await db.storePost.update({ where: { id }, data: { active: false } }); return true; }
  const legacy = await fetchOwnedPost(id, scope);
  if (!legacy || !blogId()) return false;
  const token = await accessToken();
  if (!token) return false;
  try { const response = await fetch(`${BLOGGER_BASE}/blogs/${encodeURIComponent(blogId())}/posts/${encodeURIComponent(id)}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` }, cache: "no-store" }); return response.ok || response.status === 204; } catch { return false; }
}

/** Native posts are database-backed; no external publishing keys are required. */
export function bloggerConfigured() { return true; }
