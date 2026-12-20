import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, readJson, withAuth } from "@/lib/api";

export const GET = withAuth(async (_req, { user }) => {
  const notifications = await db.chatNotification.findMany({ where: { userId: user.id }, orderBy: { createdAt: "desc" }, take: 100, include: { conversation: { select: { id: true, subject: true, customerId: true } } } });
  const seen = new Set<string>();
  const unreadSeen = new Set<string>();
  const grouped = notifications.filter((notification) => {
    if (seen.has(notification.conversationId)) return false;
    seen.add(notification.conversationId);
    return true;
  }).slice(0, 20);
  const unreadCounts = notifications.reduce((counts, notification) => {
    if (!notification.readAt && !unreadSeen.has(notification.conversationId)) {
      unreadSeen.add(notification.conversationId);
      if (notification.conversation.customerId) counts.customer += 1;
      else counts.private += 1;
    }
    return counts;
  }, { private: 0, customer: 0 });
  return ok({ unread: unreadCounts.private + unreadCounts.customer, unreadPrivate: unreadCounts.private, unreadCustomer: unreadCounts.customer, notifications: grouped });
}, ["admin", "super_admin", "reseller", "customer"]);

export const PATCH = withAuth(async (req: NextRequest, { user }) => {
  const body = await readJson<{ conversationId?: string; inbox?: "private" | "customer" }>(req);
  const conversationFilter = body.inbox === "customer" ? { conversation: { customerId: { not: null } } } : body.inbox === "private" ? { conversation: { customerId: null } } : {};
  await db.chatNotification.updateMany({ where: { userId: user.id, readAt: null, ...(body.conversationId ? { conversationId: body.conversationId } : {}), ...conversationFilter }, data: { readAt: new Date() } });
  return ok({ ok: true });
}, ["admin", "super_admin", "reseller", "customer"]);
