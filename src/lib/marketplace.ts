import { db } from "@/lib/db";

export type MarketplaceScope = "main" | string;
export type MarketplaceItem = { id: string; title: string; price: string; description: string; url: string; whatsapp: string; imageUrl?: string };
export type BlogItem = { id: string; title: string; excerpt: string; content: string; url: string; published: string; labels: string[]; imageUrl?: string };

type BloggerPost = { id: string; title?: string; content?: string; url?: string; published?: string; labels?: string[] };
const BLOGGER_BASE = "https://www.googleapis.com/blogger/v3";

function blogId() { return process.env.BLOGGER_BLOG_ID?.trim() ?? ""; }
function stripHtml(value: string) { return value.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim(); }
function extract(content: string, label: string) { return content.match(new RegExp(`${label}\\s*[:\\-]\\s*([^<\\n|]+)`, "i"))?.[1]?.trim() ?? ""; }
function extractImage(content: string) { return content.match(/(?:image|photo|imageurl)\s*[:\-]\s*(https?:\/\/\S+)/i)?.[1]?.trim(); }
export function postHtml(content: string) {
  return content.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<iframe[\s\S]*?<\/iframe>/gi, "").replace(/ on\w+\s*=\s*(['"]).*?\1/gi, "").replace(/javascript:/gi, "").replace(/\r?\n/g, "<br />");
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
  const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refresh, grant_type: "refresh_token" }), cache: "no-store" });
  if (!response.ok) return "";
  const result = (await response.json()) as { access_token?: string };
  return result.access_token ?? "";
}

async function bloggerFetch<T>(path: string, init?: RequestInit): Promise<T | null> {
  const id = blogId(); const token = await accessToken();
  if (!id || !token) return null;
  const response = await fetch(`${BLOGGER_BASE}${path}`, { ...init, headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "Content-Type": "application/json", ...(init?.headers ?? {}) }, cache: "no-store" });
  if (!response.ok && response.status === 401 && process.env.BLOGGER_REFRESH_TOKEN && process.env.BLOGGER_CLIENT_ID && process.env.BLOGGER_CLIENT_SECRET) {
    const refreshed = await accessToken(true);
    if (refreshed && refreshed !== token) {
      const retry = await fetch(`${BLOGGER_BASE}${path}`, { ...init, headers: { Authorization: `Bearer ${refreshed}`, Accept: "application/json", "Content-Type": "application/json", ...(init?.headers ?? {}) }, cache: "no-store" });
      if (retry.ok) return (await retry.json()) as T;
    }
  }
  if (!response.ok) return null;
  return (await response.json()) as T;
}

export async function marketplaceEnabled() {
  try { return (await db.marketplaceConfig.findUnique({ where: { id: "default" } }))?.enabled === true; } catch { return false; }
}

export async function fetchScopedPosts(scope: MarketplaceScope, kind: "marketplace" | "blog"): Promise<BloggerPost[]> {
  if (kind === "marketplace" && !(await marketplaceEnabled())) return [];
  const label = kind === "marketplace" ? "marketplace" : "blog";
  const result = await bloggerFetch<{ items?: BloggerPost[] }>(`/blogs/${encodeURIComponent(blogId())}/posts?fetchBodies=true&maxResults=50&labels=${encodeURIComponent(label)}`);
  return (result?.items ?? []).filter((post) => (post.labels ?? []).includes(storeLabel(scope)));
}

export async function fetchMarketplaceItems(scope: MarketplaceScope = "main"): Promise<MarketplaceItem[]> {
  const posts = await fetchScopedPosts(scope, "marketplace");
  return posts.map((post) => { const raw = post.content ?? ""; const text = stripHtml(raw); return { id: post.id, title: post.title?.trim() || "Marketplace item", price: extract(text, "price") || "Ask seller", description: (text.split(/(?:price|whatsapp|image|photo)\s*[:\-]/i)[0] || text).slice(0, 160), url: post.url || "#", whatsapp: normalizeWhatsApp(extract(text, "whatsapp")), imageUrl: extractImage(raw) }; }).filter((item) => item.whatsapp);
}

export async function fetchBlogPosts(scope: MarketplaceScope = "main"): Promise<BlogItem[]> {
  return (await fetchScopedPosts(scope, "blog")).map((post) => ({ id: post.id, title: post.title?.trim() || "Untitled post", excerpt: stripHtml(post.content ?? "").slice(0, 220), content: post.content ?? "", url: post.url || "#", published: post.published || "", labels: post.labels ?? [], imageUrl: extractImage(post.content ?? "") }));
}

export async function fetchBloggerPost(id: string) { return bloggerFetch<BloggerPost>(`/blogs/${encodeURIComponent(blogId())}/posts/${encodeURIComponent(id)}?fetchBodies=true`); }

export async function publishBloggerPost(input: { scope: MarketplaceScope; kind: "marketplace" | "blog"; title: string; price?: string; whatsapp?: string; description: string; imageUrl?: string; author?: string }) {
  const content = `${input.imageUrl?.trim() ? `Image: ${input.imageUrl.trim()}\n` : ""}${input.author?.trim() ? `Author: ${input.author.trim()}\n` : ""}${input.kind === "marketplace" ? `Price: ${input.price?.trim() || "Ask seller"}\nWhatsApp: ${input.whatsapp?.trim() || ""}\n\n` : ""}${input.description.trim()}`;
  return bloggerFetch<BloggerPost>(`/blogs/${encodeURIComponent(blogId())}/posts`, { method: "POST", body: JSON.stringify({ kind: "blogger#post", title: input.title.trim(), content, labels: [input.kind, storeLabel(input.scope)] }) });
}

export async function updateBloggerPost(id: string, input: { title: string; content: string }) {
  return bloggerFetch<BloggerPost>(`/blogs/${encodeURIComponent(blogId())}/posts/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ kind: "blogger#post", title: input.title.trim(), content: input.content }) });
}

export async function deleteBloggerPost(id: string) {
  const idValue = blogId(); const token = await accessToken();
  if (!idValue || !token) return false;
  const response = await fetch(`${BLOGGER_BASE}/blogs/${encodeURIComponent(idValue)}/posts/${encodeURIComponent(id)}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  return response.ok;
}

export function bloggerConfigured() { return Boolean(blogId() && (process.env.BLOGGER_ACCESS_TOKEN || (process.env.BLOGGER_REFRESH_TOKEN && process.env.BLOGGER_CLIENT_ID && process.env.BLOGGER_CLIENT_SECRET))); }
