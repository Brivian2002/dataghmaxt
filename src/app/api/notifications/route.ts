import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { ok, readJson, withAuth } from "@/lib/api";

async function notificationConversationScope(user: { id: string; role: string }, inbox?: "private" | "customer") {
  if (user.role === "admin" || user.role === "super_admin") {
    if (inbox === "private") return { customerId: null };
    if (inbox === "customer") return { customerId: { not: null }, resellerId: null };
    return { OR: [{ customerId: null }, { customerId: { not: null }, resellerId: null }] };
  }
  if (user.role === "reseller") {
    const reseller = await db.reseller.findUnique({ where: { userId: user.id }, select: { id: true } });
    const resellerId = reseller?.id ?? "__none__";
    if (inbox === "private") return { resellerId, customerId: null };
    if (inbox === "customer") return { resellerId, customerId: { not: null } };
    return { resellerId };
  }
  if (user.role === "customer") {
    const customer = await db.customer.findUnique({ where: { userId: user.id }, select: { id: true } });
    return { customerId: customer?.id ?? "__none__" };
  }
  return { id: "__none__" };
}

export const GET = withAuth(async (_req, { user }) => {
  const scope = await notificationConversationScope(user);
  const notifications = await db.chatNotification.findMany({ where: { userId: user.id, conversation: scope }, orderBy: { createdAt: "desc" }, take: 100, include: { conversation: { select: { id: true, subject: true, customerId: true } } } });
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
  const scope = await notificationConversationScope(user, body.inbox);
  await db.chatNotification.updateMany({ where: { userId: user.id, readAt: null, ...(body.conversationId ? { conversationId: body.conversationId } : {}), conversation: scope }, data: { readAt: new Date() } });
  return ok({ ok: true });
}, ["admin", "super_admin", "reseller", "customer"]);
