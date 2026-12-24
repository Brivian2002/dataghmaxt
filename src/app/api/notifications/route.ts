import { NextRequest } from "next/server";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { db } from "@/lib/db";

async function notificationConversationScope(user: { id: string; role: string }, inbox?: "private" | "customer") {
  if (user.role === "admin" || user.role === "super_admin") {
    if (inbox === "private") return { customerId: null };
    if (inbox === "customer") return { customerId: { not: null }, resellerId: null };
    return { OR: [{ customerId: null }, { customerId: { not: null }, resellerId: null }] };
  }
  if (user.role === "reseller") {
    const reseller = await db.reseller.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (inbox === "private") return { resellerId: reseller?.id ?? "__none__", customerId: null };
    if (inbox === "customer") return { resellerId: reseller?.id ?? "__none__", customerId: { not: null } };
    return { resellerId: reseller?.id ?? "__none__" };
  }
  if (user.role === "customer") {
    const customer = await db.customer.findUnique({ where: { userId: user.id }, select: { id: true } });
    return { customerId: customer?.id ?? "__none__" };
  }
  return { id: "__none__" };
}

export const GET = withAuth(async (_req: NextRequest, { user }) => {
  const scope = await notificationConversationScope(user);
  const notifications = await db.chatNotification.findMany({ where: { userId: user.id, conversation: scope }, orderBy: { createdAt: "desc" }, take: 100, distinct: ["conversationId"], select: { id: true, conversationId: true, type: true, readAt: true, createdAt: true, conversation: { select: { id: true, subject: true, customerId: true, status: true } } } });
  const unread = notifications.filter((notification) => !notification.readAt);
  const unreadPrivate = unread.filter((notification) => !notification.conversation.customerId).length;
  const unreadCustomer = unread.length - unreadPrivate;
  return ok({ unread: unread.length, unreadPrivate, unreadCustomer, notifications: notifications.slice(0, 20) });
}, ["admin", "super_admin", "reseller", "customer"]);

export const PATCH = withAuth(async (req: NextRequest, { user }) => {
  const body = await readJson<{ conversationId?: string; inbox?: "private" | "customer" }>(req);
  if (!body.conversationId) return err("Select a conversation to mark as read", 422, "conversation_required");
  const scope = await notificationConversationScope(user, body.inbox);
  const conversation = await db.chatConversation.findFirst({ where: { id: body.conversationId, ...scope }, select: { id: true } });
  if (!conversation) return err("Conversation not found", 404, "not_found");
  await db.chatNotification.updateMany({ where: { userId: user.id, conversationId: conversation.id, readAt: null }, data: { readAt: new Date() } });
  return ok({ ok: true, conversationId: conversation.id });
}, ["admin", "super_admin", "reseller", "customer"]);
