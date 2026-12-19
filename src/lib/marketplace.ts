import { db } from "@/lib/db";

export type MarketplaceScope = "main" | string;
export type MarketplaceItem = { id: string; title: string; price: string; description: string; url: string; whatsapp: string; imageUrl?: string; seller?: string };
export type BlogItem = { id: string; title: string; excerpt: string; content: string; url: string; published: string; labels: string[]; imageUrl?: string; author?: string };
export type StorePost = { id: string; title: string; content: string; description?: string; kind?: "marketplace" | "blog"; author?: string; imageUrl?: string; price?: string; whatsapp?: string; url?: string; published?: string; labels?: string[] };
const BLOGGER_BASE = "https://www.googleapis.com/blogger/v3";

type BloggerPost = StorePost;
function blogId() { return process.env.BLOGGER_BLOG_ID?.trim() ?? ""; }
function stripHtml(value: string) { return value.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<br\s*\/?\s*>/gi, "\n").replace(/<\/(?:p|div|li|h[1-6])\s*>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim(); }
function extract(content: string, label: string) { return content.match(new RegExp(`${label}\\s*[:\\-]\\s*([^<\\n|]*?)(?=\\n|\\s+(?:price|whatsapp|image|photo|author)\\s*[:\\-]|$)`, "i"))?.[1]?.trim() ?? ""; }
function extractImage(content: string) { return content.match(/(?:image|photo|imageurl)\s*[:\-]\s*(https?:\/\/[^<\s]+)/i)?.[1]?.trim(); }
function editableFields(post: BloggerPost, kind: "marketplace" | "blog") {
  const raw = post.content ?? "";
  const imageUrl = extractImage(raw) ?? raw.match(/<img[^>]+src=["'](https:\/\/[^"']+)["']/i)?.[1] ?? "";
  const text = stripHtml(raw);
  const description = stripHtml(raw.replace(/(?:<p>\s*)?(?:Image|Author|Price|WhatsApp)\s*[:\-]\s*[^<\n]+(?:<\/p>)?/gi, "").replace(/<img\b[^>]*>/gi, "").replace(/<\/?div\b[^>]*>/gi, "")).trim();
  return { description, author: extract(text, "author"), imageUrl, price: kind === "marketplace" ? extract(text, "price") : "", whatsapp: kind === "marketplace" ? extract(text, "whatsapp") : "" };
}
function removeContactNoise(value: string) {
  return value.split(/\r?\n|<br\s*\/?\s*>/i).filter((line) => !/\b(?:whatsapp|wa\.me|contact|phone|call)\s*[:\-]?\s*\+?[\d\s().-]{7,}/i.test(line)).join(" ").replace(/\b(?:whatsapp|wa\.me)\s*[:\-]?\s*/gi, " ").replace(/(?:\+?233[\s().-]*|0[\s().-]*)(?:\d[\s().-]*){9}\b/g, " ").replace(/\s+/g, " ").trim();
}
export function postHtml(content: string) {
  return content.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r?\n/g, "<br />");
}
function escapeAttribute(content: string) { return postHtml(content).replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
function safeImageUrl(raw?: string) {
  if (!raw?.trim()) return "";
  try { const url = new URL(raw.trim()); return url.protocol === "https:" ? url.toString() : ""; } catch { return ""; }
}
function normalizeWhatsApp(raw: string) { const digits = raw.replace(/\D/g, ""); if (digits.startsWith("0") && digits.length === 10) return `233${digits.slice(1)}`; if (digits.startsWith("233") && digits.length === 12) return digits; return ""; }
function storeLabel(scope: MarketplaceScope) { return `store:${scope}`; }
function kindLabels(kind: "marketplace" | "blog") { return kind === "blog" ? ["BLOG"] : ["MARKETPLACE", "PRODUCT"]; }
function labelsFor(kind: "marketplace" | "blog", scope: MarketplaceScope, id: string) { return [...kindLabels(kind), storeLabel(scope), `app:${id}`]; }

function contentFor(input: { kind: "marketplace" | "blog"; title: string; description: string; author?: string | null; imageUrl?: string | null; price?: string | null; whatsapp?: string | null }) {
  const safeImage = safeImageUrl(input.imageUrl ?? undefined);
  const author = input.author?.trim() ?? "";
  const imageHtml = safeImage ? `<p>Image: ${postHtml(safeImage)}</p><img src="${escapeAttribute(safeImage)}" alt="${escapeAttribute(input.title)}" />` : "";
  const authorHtml = author ? `<p>Author: ${postHtml(author)}</p>` : "";
  if (input.kind === "marketplace") {
    const phone = normalizeWhatsApp(input.whatsapp ?? "");
    return `${authorHtml}<p>Price: ${postHtml(input.price?.trim() || "Ask seller")}</p><p>WhatsApp: ${phone}</p>${imageHtml}<div>${postHtml(input.description.trim())}</div>`;
  }
  return `${authorHtml}${imageHtml}<div>${postHtml(input.description.trim())}</div>`;
}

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
      if (refreshed) response = await request(refreshed);
    }
    if (!response.ok) return null;
    if (response.status === 204) return {} as T;
    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("json")) return {} as T;
    return (await response.json()) as T;
  } catch { return null; }
}

export async function marketplaceEnabled() {
  try { return (await db.marketplaceConfig.findUnique({ where: { id: "default" } }))?.enabled === true; } catch { return false; }
}

export async function fetchScopedPosts(scope: MarketplaceScope, kind: "marketplace" | "blog"): Promise<BloggerPost[]> {
  const local = await db.storePost.findMany({ where: { scope, kind, active: true }, orderBy: { publishedAt: "desc" }, take: 50 });
  const localPosts: BloggerPost[] = local.map((post) => ({ id: post.id, title: post.title, content: `${post.imageUrl ? `Image: ${post.imageUrl}\n` : ""}${post.author ? `Author: ${post.author}\n` : ""}${kind === "marketplace" ? `Price: ${post.price ?? "Ask seller"}\nWhatsApp: ${post.whatsapp ?? ""}\n\n` : ""}${post.content}`, description: post.content, kind: kind as "marketplace" | "blog", author: post.author ?? "", imageUrl: post.imageUrl ?? "", price: post.price ?? "", whatsapp: post.whatsapp ?? "", published: post.publishedAt.toISOString(), labels: [kind, storeLabel(scope)] }));
  // Native platform posts publish directly to their storefront. The visibility
  // switch only gates optional legacy Blogger imports, never saved local posts.
  if (kind === "marketplace" && !(await marketplaceEnabled())) return localPosts;
  const bloggerId = encodeURIComponent(blogId());
  const [canonical, legacy] = bloggerId ? await Promise.all([
    bloggerFetch<{ items?: BloggerPost[] }>(`/blogs/${bloggerId}/posts?fetchBodies=true&maxResults=50&labels=${encodeURIComponent(kind === "blog" ? "BLOG" : "MARKETPLACE")}`),
    bloggerFetch<{ items?: BloggerPost[] }>(`/blogs/${bloggerId}/posts?fetchBodies=true&maxResults=50&labels=${encodeURIComponent(kind)}`),
  ]) : [null, null];
  const mappedBloggerIds = new Set(local.map((post) => post.bloggerPostId).filter((id): id is string => Boolean(id)));
  const byId = new Map<string, BloggerPost>();
  for (const post of [...(canonical?.items ?? []), ...(legacy?.items ?? [])]) {
    const labels = (post.labels ?? []).map((label) => label.toLowerCase());
    const rightKind = labels.includes(kind) || labels.includes(kindLabels(kind)[0].toLowerCase());
    if (rightKind && labels.includes(storeLabel(scope).toLowerCase()) && !mappedBloggerIds.has(post.id)) byId.set(post.id, { ...post, kind, ...editableFields(post, kind) });
  }
  return [...localPosts, ...byId.values()].slice(0, 50);
}

export async function fetchMarketplaceItems(scope: MarketplaceScope = "main"): Promise<MarketplaceItem[]> {
  const posts = await fetchScopedPosts(scope, "marketplace");
  return posts.map((post) => { const raw = post.content ?? ""; const text = stripHtml(raw); return { id: post.id, title: removeContactNoise(post.title?.trim() || "Marketplace item"), price: removeContactNoise(extract(text, "price")) || "Ask seller", description: removeContactNoise((text.split(/(?:price|whatsapp|image|photo|author)\s*[:\-]/i).filter(Boolean).at(-1) || text).slice(0, 600)), url: post.url || "#", whatsapp: normalizeWhatsApp(extract(text, "whatsapp")), imageUrl: extractImage(raw), seller: removeContactNoise(extract(text, "author")) || "Community seller" }; }).filter((item) => item.whatsapp);
}

export async function fetchBlogPosts(scope: MarketplaceScope = "main"): Promise<BlogItem[]> {
  return (await fetchScopedPosts(scope, "blog")).map((post) => {
    const raw = post.content ?? "";
    const content = raw.replace(/(?:<p>\s*)?(?:Image|Author)\s*[:\-]\s*[^<\n]+(?:<\/p>)?/gi, "").trim();
    const storePath = scope === "main" ? "" : `${encodeURIComponent(scope)}/`;
    return { id: post.id, title: post.title?.trim() || "Untitled post", excerpt: stripHtml(content).slice(0, 220), content, url: `/${storePath}blog/${encodeURIComponent(post.id)}`, published: post.published || "", labels: post.labels ?? [], imageUrl: extractImage(raw), author: extract(stripHtml(raw), "author") || undefined };
  });
}

export async function fetchOwnedPost(id: string, scope: MarketplaceScope) {
  const local = await db.storePost.findFirst({ where: { id, scope, active: true } });
  if (local) return { id: local.id, scope, kind: local.kind, title: local.title, content: local.content, description: local.content, author: local.author ?? "", imageUrl: local.imageUrl ?? "", price: local.price ?? "", whatsapp: local.whatsapp ?? "", labels: [local.kind, storeLabel(scope)] };
  const post = blogId() ? await bloggerFetch<BloggerPost>(`/blogs/${encodeURIComponent(blogId())}/posts/${encodeURIComponent(id)}?fetchBodies=true`) : null;
  if (!post || !(post.labels ?? []).some((label) => label.toLowerCase() === storeLabel(scope).toLowerCase())) return null;
  const kind = (post.labels ?? []).some((label) => label.toLowerCase() === "blog") ? "blog" : "marketplace";
  return { ...post, ...editableFields(post, kind), kind, scope };
}

export async function publishBloggerPost(input: { scope: MarketplaceScope; kind: "marketplace" | "blog"; title: string; price?: string; whatsapp?: string; description: string; imageUrl?: string; author?: string }) {
  const normalizedPhone = input.kind === "marketplace" ? normalizeWhatsApp(input.whatsapp ?? "") : "";
  if (input.kind === "marketplace" && !normalizedPhone) return null;
  const imageUrl = safeImageUrl(input.imageUrl);
  if (input.imageUrl?.trim() && !imageUrl) return null;
  const saved = await db.storePost.create({ data: {
    scope: input.scope, kind: input.kind, title: input.title.trim(), content: input.description.trim(), imageUrl: imageUrl || null,
    author: input.author?.trim() || null, price: input.kind === "marketplace" ? input.price?.trim() || null : null,
    whatsapp: input.kind === "marketplace" ? normalizedPhone : null, active: true,
  } });
  let bloggerSynced = false;
  if (bloggerConfigured()) {
    const external = await bloggerFetch<BloggerPost>(`/blogs/${encodeURIComponent(blogId())}/posts/`, { method: "POST", body: JSON.stringify({ kind: "blogger#post", title: saved.title, content: contentFor({ ...saved, kind: input.kind, description: saved.content }), labels: labelsFor(saved.kind as "marketplace" | "blog", saved.scope, saved.id), isDraft: false }) });
    if (external?.id) {
      await db.storePost.update({ where: { id: saved.id }, data: { bloggerPostId: external.id } });
      bloggerSynced = true;
    }
  }
  return { id: saved.id, title: saved.title, content: saved.content, url: `/${input.scope === "main" ? "" : `${encodeURIComponent(input.scope)}/`}${input.kind === "marketplace" ? "marketplace" : "blog"}#post-${saved.id}`, published: saved.publishedAt.toISOString(), labels: labelsFor(input.kind, input.scope, saved.id), bloggerSynced };
}

export async function updateOwnedPost(id: string, scope: MarketplaceScope, input: { title: string; kind: "marketplace" | "blog"; description: string; author?: string; imageUrl?: string; price?: string; whatsapp?: string }) {
  const imageUrl = safeImageUrl(input.imageUrl);
  if (input.imageUrl?.trim() && !imageUrl) return null;
  const whatsapp = input.kind === "marketplace" ? normalizeWhatsApp(input.whatsapp ?? "") : "";
  if (input.kind === "marketplace" && !whatsapp) return null;
  const local = await db.storePost.findFirst({ where: { id, scope, active: true } });
  if (local) {
    const updated = await db.storePost.update({ where: { id }, data: { title: input.title.trim(), content: input.description.trim(), author: input.author?.trim() || null, imageUrl: imageUrl || null, price: input.kind === "marketplace" ? input.price?.trim() || null : null, whatsapp: input.kind === "marketplace" ? whatsapp : null } });
    if (bloggerConfigured()) {
      const labels = labelsFor(local.kind as "marketplace" | "blog", scope, local.id);
      const payload = { kind: "blogger#post", title: updated.title, content: contentFor({ kind: input.kind, title: updated.title, description: updated.content, author: updated.author, imageUrl: updated.imageUrl, price: updated.price, whatsapp: updated.whatsapp }), labels: labelsFor(input.kind, scope, local.id), isDraft: false };
      const external = local.bloggerPostId
        ? await bloggerFetch<BloggerPost>(`/blogs/${encodeURIComponent(blogId())}/posts/${encodeURIComponent(local.bloggerPostId)}`, { method: "PUT", body: JSON.stringify(payload) })
        : await bloggerFetch<BloggerPost>(`/blogs/${encodeURIComponent(blogId())}/posts/`, { method: "POST", body: JSON.stringify(payload) });
      if (external?.id && !local.bloggerPostId) await db.storePost.update({ where: { id }, data: { bloggerPostId: external.id } });
    }
    return updated;
  }
  const legacy = await fetchOwnedPost(id, scope);
  if (!legacy || !bloggerConfigured()) return null;
  const post = await bloggerFetch<BloggerPost>(`/blogs/${encodeURIComponent(blogId())}/posts/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ kind: "blogger#post", title: input.title.trim(), content: contentFor({ kind: input.kind, title: input.title, description: input.description, author: input.author, imageUrl: imageUrl || undefined, price: input.price, whatsapp }), labels: legacy.labels ?? [] }) });
  return post;
}

export async function deleteOwnedPost(id: string, scope: MarketplaceScope) {
  const local = await db.storePost.findFirst({ where: { id, scope, active: true } });
  if (local) {
    if (local.bloggerPostId) {
      const deleted = await bloggerFetch<Record<string, unknown>>(`/blogs/${encodeURIComponent(blogId())}/posts/${encodeURIComponent(local.bloggerPostId)}`, { method: "DELETE" });
      if (!deleted) return false;
    }
    await db.storePost.update({ where: { id }, data: { active: false } });
    return true;
  }
  const legacy = await fetchOwnedPost(id, scope);
  if (!legacy || !bloggerConfigured()) return false;
  const deleted = await bloggerFetch<Record<string, unknown>>(`/blogs/${encodeURIComponent(blogId())}/posts/${encodeURIComponent(id)}`, { method: "DELETE" });
  return Boolean(deleted);
}

export function bloggerConfigured() {
  return Boolean(blogId() && process.env.BLOGGER_REFRESH_TOKEN?.trim() && process.env.BLOGGER_CLIENT_ID?.trim() && process.env.BLOGGER_CLIENT_SECRET?.trim());
}
