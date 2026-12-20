import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";

async function adminIds() {
  const admins = await db.user.findMany({ where: { role: { in: ["admin", "super_admin"] }, status: "active" }, select: { id: true }, take: 20 });
  return admins.map((admin) => admin.id);
}

async function visibleWhere(user: { id: string; role: string }) {
  if (user.role === "admin" || user.role === "super_admin") return {};
  if (user.role === "reseller") {
    const reseller = await db.reseller.findUnique({ where: { userId: user.id }, select: { id: true } });
    return reseller ? { resellerId: reseller.id } : { id: "__none__" };
  }
  const customer = await db.customer.findUnique({ where: { userId: user.id }, select: { id: true } });
  return customer ? { customerId: customer.id } : { id: "__none__" };
}

export const GET = withAuth(async (req: NextRequest, { user }) => {
  const mode = req.nextUrl.searchParams.get("mode");
  const baseWhere = await visibleWhere(user);
  const where = mode === "customer"
    ? { ...baseWhere, customerId: { not: null }, ...((user.role === "admin" || user.role === "super_admin") ? { resellerId: null } : {}) }
    : mode === "private"
      ? { ...baseWhere, customerId: null, resellerId: { not: null } }
      : baseWhere;
  const [conversations, unreadNotifications] = await Promise.all([
    db.chatConversation.findMany({ where, orderBy: { updatedAt: "desc" }, take: 50, include: { messages: { orderBy: { createdAt: "asc" }, take: 100, include: { sender: { select: { email: true, role: true } } } }, reseller: { select: { storeName: true, username: true, userId: true, storeLogoUrl: true } }, customer: { select: { name: true, normalizedPhone: true, userId: true } } } }),
    db.chatNotification.findMany({ where: { userId: user.id, readAt: null }, select: { conversationId: true } }),
  ]);
  const unreadByConversation = unreadNotifications.reduce<Record<string, number>>((counts, notification) => {
    counts[notification.conversationId] = (counts[notification.conversationId] ?? 0) + 1;
    return counts;
  }, {});
  return ok({ conversations, unread: unreadNotifications.length, unreadByConversation });
}, ["admin", "super_admin", "reseller", "customer"]);

export const POST = withAuth(async (req: NextRequest, { user }) => {
  const body = await readJson<{ conversationId?: string; body?: string; subject?: string; resellerId?: string; resellerUsername?: string }>(req);
  const text = body.body?.trim() ?? "";
  if (text.length < 1 || text.length > 2000) return err("Message must be between 1 and 2,000 characters", 422, "invalid_message");

  let conversation = body.conversationId ? await db.chatConversation.findUnique({ where: { id: body.conversationId }, include: { reseller: { select: { userId: true } }, customer: { select: { userId: true } } } }) : null;
  if (conversation) {
    const allowed = user.role === "admin" || user.role === "super_admin" || conversation.reseller?.userId === user.id || conversation.customer?.userId === user.id;
    if (!allowed) return err("You cannot access this conversation", 403, "forbidden");
  } else {
    const admins = await adminIds();
    if (user.role === "reseller") {
      const reseller = await db.reseller.findUnique({ where: { userId: user.id }, select: { id: true } });
      if (!reseller || !admins[0]) return err("Support is not available", 503, "support_unavailable");
      conversation = await db.chatConversation.create({ data: { subject: body.subject?.trim() || "Reseller support", createdById: user.id, resellerId: reseller.id }, include: { reseller: { select: { userId: true } }, customer: { select: { userId: true } } } });
    } else if (user.role === "customer") {
      const customer = await db.customer.findUnique({ where: { userId: user.id }, select: { id: true, resellerId: true } });
      if (!customer) return err("Customer profile not found", 422, "profile_missing");
      const store = body.resellerUsername?.trim()
        ? await db.reseller.findUnique({ where: { username: body.resellerUsername.trim() }, select: { id: true, status: true } })
        : null;
      if (body.resellerUsername?.trim() && (!store || store.status !== "active")) return err("That storefront is not available", 404, "store_not_found");
      conversation = await db.chatConversation.create({ data: { subject: body.subject?.trim() || "Customer support", createdById: user.id, customerId: customer.id, resellerId: store?.id || body.resellerId || customer.resellerId || undefined }, include: { reseller: { select: { userId: true } }, customer: { select: { userId: true } } } });
    } else {
      if (!body.resellerId) return err("Select a reseller for this conversation", 422, "reseller_required");
      conversation = await db.chatConversation.create({ data: { subject: body.subject?.trim() || "Reseller support", createdById: user.id, resellerId: body.resellerId }, include: { reseller: { select: { userId: true } }, customer: { select: { userId: true } } } });
    }
  }

  const message = await db.$transaction(async (tx) => {
    const created = await tx.chatMessage.create({ data: { conversationId: conversation!.id, senderId: user.id, body: text }, include: { sender: { select: { email: true, role: true } } } });
    await tx.chatConversation.update({ where: { id: conversation!.id }, data: { updatedAt: new Date() } });
    const recipients = new Set<string>();
    if (user.role === "admin" || user.role === "super_admin") {
      if (conversation!.reseller?.userId) recipients.add(conversation!.reseller.userId);
      if (conversation!.customer?.userId) recipients.add(conversation!.customer.userId);
    } else if (conversation!.customer?.userId) {
      if (conversation!.reseller?.userId) recipients.add(conversation!.reseller.userId);
      else for (const id of await adminIds()) recipients.add(id);
    } else {
      for (const id of await adminIds()) recipients.add(id);
    }
    recipients.delete(user.id);
    if (recipients.size) await tx.chatNotification.createMany({ data: [...recipients].map((userId) => ({ userId, conversationId: conversation!.id, type: "message" })) });
    return created;
  });
  return ok({ conversationId: conversation.id, message }, 201);
}, ["admin", "super_admin", "reseller", "customer"]);

export const DELETE = withAuth(async (req: NextRequest, { user }) => {
  const conversationId = req.nextUrl.searchParams.get("conversationId")?.trim();
  if (!conversationId) return err("Conversation ID is required", 422, "conversation_required");
  const conversation = await db.chatConversation.findUnique({ where: { id: conversationId }, include: { reseller: { select: { userId: true } }, customer: { select: { userId: true } } } });
  if (!conversation) return err("Chat not found", 404, "not_found");
  const allowed = user.role === "admin" || user.role === "super_admin" || conversation.reseller?.userId === user.id || conversation.customer?.userId === user.id;
  if (!allowed) return err("You cannot delete this conversation", 403, "forbidden");
  await db.chatConversation.delete({ where: { id: conversationId } });
  return ok({ deleted: true, conversationId });
}, ["admin", "super_admin", "reseller", "customer"]);
