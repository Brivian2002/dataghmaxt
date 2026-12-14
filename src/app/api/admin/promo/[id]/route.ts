import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { writeAudit } from "@/lib/audit";

const ACCENTS = ["gold", "navy", "success", "info"];

/** PATCH /api/admin/promo/[id] - edit, hide/show or pin/unpin a post. */
export const PATCH = withAuth<{ params: Promise<{ id: string }> }>(async (req, { params, user }) => {
  const { id } = await params;
  const existing = await db.promoPost.findUnique({ where: { id } });
  if (!existing) return err("Post not found", 404);

  const body = await readJson<{
    title?: string;
    message?: string;
    imageUrl?: string | null;
    ctaLabel?: string | null;
    ctaUrl?: string | null;
    accent?: string;
    active?: boolean;
    pinned?: boolean;
    sortOrder?: number;
  }>(req);

  const data: Record<string, unknown> = {};
  if (typeof body.title === "string" && body.title.trim().length >= 3) data.title = body.title.trim().slice(0, 120);
  if (typeof body.message === "string" && body.message.trim().length >= 3) data.message = body.message.trim().slice(0, 400);
  if (body.imageUrl !== undefined) data.imageUrl = (body.imageUrl ?? "").trim() || null;
  if (body.ctaLabel !== undefined) data.ctaLabel = (body.ctaLabel ?? "").trim() || null;
  if (body.ctaUrl !== undefined) data.ctaUrl = (body.ctaUrl ?? "").trim() || null;
  if (body.accent !== undefined && ACCENTS.includes(body.accent)) data.accent = body.accent;
  if (typeof body.active === "boolean") data.active = body.active;
  if (typeof body.pinned === "boolean") data.pinned = body.pinned;
  if (typeof body.sortOrder === "number") data.sortOrder = Math.max(0, Math.min(1000, Math.round(body.sortOrder)));

  if (Object.keys(data).length === 0) return err("Nothing to update");

  const updated = await db.promoPost.update({ where: { id }, data });
  await writeAudit({ actorId: user.id, action: "promo.update", entityType: "promo_post", entityId: id, oldValue: existing, newValue: updated });
  return ok(updated);
}, ["super_admin", "admin"]);

/** DELETE /api/admin/promo/[id] - remove a post permanently. */
export const DELETE = withAuth<{ params: Promise<{ id: string }> }>(async (_req, { params, user }) => {
  const { id } = await params;
  const existing = await db.promoPost.findUnique({ where: { id } });
  if (!existing) return err("Post not found", 404);

  await db.promoPost.delete({ where: { id } });
  await writeAudit({ actorId: user.id, action: "promo.delete", entityType: "promo_post", entityId: id, oldValue: existing });
  return ok({ deleted: true });
}, ["super_admin", "admin"]);
