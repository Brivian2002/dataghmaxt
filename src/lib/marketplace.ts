import { db } from "@/lib/db";

export type MarketplaceItem = {
  id: string;
  title: string;
  price: string;
  description: string;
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
        description: (text.split(/(?:price|whatsapp)\s*[:\-]/i)[0] || text).slice(0, 160),
        url: post.url || "#",
        whatsapp: normalizeWhatsApp(extract(text, "whatsapp")),
      };
    }).filter((item) => item.whatsapp);
  } catch {
    return [];
  }
}
