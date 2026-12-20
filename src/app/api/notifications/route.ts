import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, readJson, withAuth } from "@/lib/api";

export const GET = withAuth(async (_req, { user }) => {
  const [unread, notifications] = await Promise.all([
    db.chatNotification.count({ where: { userId: user.id, readAt: null } }),
    db.chatNotification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 20, include: { conversation: { select: { id: true, subject: true } } } }),
  ]);
  return ok({ unread, notifications });
}, ["admin", "super_admin", "reseller", "customer"]);

export const PATCH = withAuth(async (req: NextRequest, { user }) => {
  const body = await readJson<{ conversationId?: string }>(req);
  await db.chatNotification.updateMany({ where: { userId: user.id, readAt: null, ...(body.conversationId ? { conversationId: body.conversationId } : {}) }, data: { readAt: new Date() } });
  return ok({ ok: true });
}, ["admin", "super_admin", "reseller", "customer"]);
