import { db } from "@/lib/db";

export type MarketplaceItem = {
  id: string;
  title: string;
  price: string;
  description: string;
  imageUrl: string | null;
  url: string;
  whatsapp: string;
};

function stripHtml(value: string): string {
  return value.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}

function extract(content: string, label: string): string {
  const match = content.match(new RegExp(`${label}\\s*[:\\-]\\s*([^<\\n|]+)`, "i"));
  return match?.[1]?.trim() ?? "";
}

function normalizeWhatsApp(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("0")) return `233${digits.slice(1)}`;
  return digits.startsWith("233") ? digits : "";
}

function safeImageUrl(content: string): string | null {
  const match = content.match(/<img[^>]+src=["'](https?:\/\/[^"']+)["']/i);
  return match?.[1] ?? null;
}

export async function marketplaceEnabled(): Promise<boolean> {
  try {
    const config = await db.marketplaceConfig.findUnique({ where: { id: "default" } });
    return config?.enabled === true;
  } catch {
    return false;
  }
}

export async function fetchMarketplaceItems(): Promise<MarketplaceItem[]> {
  if (!(await marketplaceEnabled())) return [];
  const blogId = process.env.BLOGGER_BLOG_ID?.trim();
  const apiKey = process.env.BLOGGER_API_KEY?.trim();
  if (!blogId || !apiKey) return [];
  try {
    const response = await fetch(`https://www.googleapis.com/blogger/v3/blogs/${encodeURIComponent(blogId)}/posts?key=${encodeURIComponent(apiKey)}&fetchBodies=true&maxResults=24`, { next: { revalidate: 120 } });
    if (!response.ok) return [];
    const body = (await response.json()) as { items?: Array<{ id: string; title?: string; content?: string; url?: string }> };
    return (body.items ?? []).map((post) => {
      const raw = post.content ?? "";
      const text = stripHtml(raw);
      return {
        id: post.id,
        title: post.title?.trim() || "Marketplace item",
        price: extract(text, "price") || "Ask seller",
        description: (text.split(/(?:price|whatsapp)\s*[:\-]/i)[0] || text).slice(0, 240),
        imageUrl: safeImageUrl(raw),
        url: post.url || "#",
        whatsapp: normalizeWhatsApp(extract(text, "whatsapp")),
      };
    }).filter((item) => item.whatsapp);
  } catch {
    return [];
  }
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

export type MarketplacePostInput = { title: string; imageUrl: string; description: string; price: string; whatsapp: string };

/**
 * Publishes a structured product post. Blogger's posts.insert requires OAuth
 * scope https://www.googleapis.com/auth/blogger; an API key is not sufficient.
 * BLOGGER_ACCESS_TOKEN is therefore intentionally read only on the server.
 */
export async function publishMarketplacePost(input: MarketplacePostInput): Promise<{ id: string; url: string | null; title: string }> {
  const blogId = process.env.BLOGGER_BLOG_ID?.trim();
  const accessToken = process.env.BLOGGER_ACCESS_TOKEN?.trim();
  if (!blogId || !accessToken) throw new Error("Blogger publishing requires BLOGGER_BLOG_ID and a server-side BLOGGER_ACCESS_TOKEN with Blogger OAuth permission.");
  const content = `<article data-marketplace-product="true"><img src="${escapeHtml(input.imageUrl)}" alt="${escapeHtml(input.title)}" /><p>${escapeHtml(input.description)}</p><p><strong>Price:</strong> ${escapeHtml(input.price)}</p><p><strong>WhatsApp:</strong> ${escapeHtml(input.whatsapp)}</p></article>`;
  const response = await fetch(`https://www.googleapis.com/blogger/v3/blogs/${encodeURIComponent(blogId)}/posts`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ title: input.title, content }),
    cache: "no-store",
  });
  const result = await response.json().catch(() => ({})) as { id?: string; url?: string; title?: string; error?: { message?: string } };
  if (!response.ok || !result.id) throw new Error(result.error?.message || "Blogger did not accept the product post.");
  return { id: result.id, url: result.url ?? null, title: result.title ?? input.title };
}
