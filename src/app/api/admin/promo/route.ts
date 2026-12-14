import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { writeAudit } from "@/lib/audit";

const KINDS = ["ad", "announcement"];
const ACCENTS = ["gold", "navy", "success", "info"];

/** GET /api/admin/promo - list all ads & announcements (newest first). */
export const GET = withAuth(async () => {
  const posts = await db.promoPost.findMany({ orderBy: [{ pinned: "desc" }, { sortOrder: "asc" }, { createdAt: "desc" }] });
  return ok(posts);
}, ["super_admin", "admin"]);

/** POST /api/admin/promo - create an ad or announcement. */
export const POST = withAuth(async (req: NextRequest, { user }) => {
  const body = await readJson<{
    kind?: string;
    title?: string;
    message?: string;
    imageUrl?: string;
    ctaLabel?: string;
    ctaUrl?: string;
    accent?: string;
    pinned?: boolean;
    sortOrder?: number;
  }>(req);

  const kind = KINDS.includes(body.kind ?? "") ? body.kind! : "announcement";
  const title = (body.title ?? "").trim();
  const message = (body.message ?? "").trim();
  if (title.length < 3) return err("Title must be at least 3 characters");
  if (message.length < 3) return err("Message must be at least 3 characters");

  const post = await db.promoPost.create({
    data: {
      kind,
      title: title.slice(0, 120),
      message: message.slice(0, 400),
      imageUrl: (body.imageUrl ?? "").trim() || null,
      ctaLabel: (body.ctaLabel ?? "").trim() || null,
      ctaUrl: (body.ctaUrl ?? "").trim() || null,
      accent: ACCENTS.includes(body.accent ?? "") ? body.accent! : "gold",
      pinned: body.pinned === true,
      sortOrder: typeof body.sortOrder === "number" ? Math.max(0, Math.min(1000, Math.round(body.sortOrder))) : 0,
    },
  });

  await writeAudit({ actorId: user.id, action: `promo.create.${kind}`, entityType: "promo_post", entityId: post.id, newValue: post });
  return ok(post, 201);
}, ["super_admin", "admin"]);
