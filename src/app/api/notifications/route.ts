import { NextRequest } from "next/server";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { db } from "@/lib/db";

async function notificationConversationScope(user: { id: string; role: string }, inbox?: "private" | "customer") {
  if (user.role === "admin" || user.role === "super_admin") {
    if (inbox === "private") return { customerId: null, guestTokenHash: null };
    const mainCustomer = [{ customerId: { not: null }, resellerId: null }, { customerId: null, guestTokenHash: { not: null }, resellerId: null }];
    const inactiveResellerCustomer = { reseller: { OR: [{ status: { not: "active" } }, { user: { status: { not: "active" } } }] }, OR: [{ customerId: { not: null } }, { customerId: null, guestTokenHash: { not: null } }] };
    if (inbox === "customer") return { OR: [...mainCustomer, inactiveResellerCustomer] };
    return { OR: [{ customerId: null, guestTokenHash: null }, ...mainCustomer, inactiveResellerCustomer] };
  }
  if (user.role === "reseller") {
    const reseller = await db.reseller.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (inbox === "private") return { resellerId: reseller?.id ?? "__none__", customerId: null, guestTokenHash: null };
    if (inbox === "customer") return { resellerId: reseller?.id ?? "__none__", OR: [{ customerId: { not: null } }, { customerId: null, guestTokenHash: { not: null } }] };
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
  const notifications = await db.chatNotification.findMany({ where: { userId: user.id, conversation: scope }, orderBy: { createdAt: "desc" }, take: 100, distinct: ["conversationId"], select: { id: true, conversationId: true, type: true, readAt: true, createdAt: true, conversation: { select: { id: true, subject: true, customerId: true, guestTokenHash: true, status: true } } } });
  const unread = notifications.filter((notification) => !notification.readAt);
  const unreadPrivate = unread.filter((notification) => !notification.conversation.customerId && !notification.conversation.guestTokenHash).length;
  const unreadCustomer = unread.length - unreadPrivate;
  const safeNotifications = notifications.slice(0, 20).map(({ conversation: { guestTokenHash: _guestTokenHash, ...conversation }, ...notification }) => ({ ...notification, conversation }));
  return ok({ unread: unread.length, unreadPrivate, unreadCustomer, notifications: safeNotifications });
}, ["admin", "super_admin", "reseller", "customer"]);

export const PATCH = withAuth(async (req: NextRequest, { user }) => {
  const body = await readJson<{ conversationId?: string; inbox?: "private" | "customer" }>(req);
  const conversationId = body.conversationId?.trim();
  if (!conversationId && !body.inbox) return err("Select a conversation or inbox to mark as read", 422, "conversation_required");
  if (body.inbox && body.inbox !== "private" && body.inbox !== "customer") return err("Select a valid inbox", 422, "invalid_inbox");
  const scope = await notificationConversationScope(user, body.inbox);
  const where = { userId: user.id, readAt: null, ...(conversationId ? { conversationId } : {}), conversation: scope };
  if (conversationId) {
    const notification = await db.chatNotification.findFirst({ where, select: { conversationId: true } });
    if (!notification) return err("Conversation not found", 404, "not_found");
  }
  const updated = await db.chatNotification.updateMany({ where, data: { readAt: new Date() } });
  return ok({ ok: true, ...(conversationId ? { conversationId } : { inbox: body.inbox }), markedRead: updated.count });
}, ["admin", "super_admin", "reseller", "customer"]);
