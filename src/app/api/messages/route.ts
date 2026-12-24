import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { writeAudit } from "@/lib/audit";

const STAFF = ["admin", "super_admin"];
const STATUSES = ["open", "waiting_customer", "resolved", "closed"] as const;
type Status = (typeof STATUSES)[number];
async function adminIds() {
  const admins = await db.user.findMany({ where: { role: { in: STAFF }, status: "active" }, select: { id: true }, take: 20 });
  return admins.map((admin) => admin.id);
}
async function visibleWhere(user: { id: string; role: string }) {
  if (STAFF.includes(user.role)) return {};
  if (user.role === "reseller") {
    const reseller = await db.reseller.findUnique({ where: { userId: user.id }, select: { id: true, status: true, user: { select: { status: true } } } });
    return reseller ? { resellerId: reseller.id } : { id: "__none__" };
  }
  const customer = await db.customer.findUnique({ where: { userId: user.id }, select: { id: true } });
  return customer ? { customerId: customer.id } : { id: "__none__" };
}
function isStaff(role: string) { return STAFF.includes(role); }
function isCustomerSupport(conversation: { customerId: string | null; guestTokenHash: string | null }) {
  return Boolean(conversation.customerId || conversation.guestTokenHash);
}

const inactiveReseller = { reseller: { OR: [{ status: { not: "active" } }, { user: { status: { not: "active" } } }] } };

export const GET = withAuth(async (req: NextRequest, { user }) => {
  const mode = req.nextUrl.searchParams.get("mode");
  const archivedView = req.nextUrl.searchParams.get("archived") === "1";
  if (archivedView && (mode !== "customer" || (!isStaff(user.role) && user.role !== "reseller"))) {
    return err("Archived support threads are available to support owners only", 403, "archive_forbidden");
  }
  const baseWhere = await visibleWhere(user);
  const archiveWhere = { archivedAt: mode === "customer" && archivedView ? { not: null } : null };
  const where = mode === "customer"
    ? { ...baseWhere, ...archiveWhere, OR: isStaff(user.role)
      ? [{ customerId: { not: null }, resellerId: null }, { customerId: null, guestTokenHash: { not: null }, resellerId: null }, { ...inactiveReseller, OR: [{ customerId: { not: null } }, { customerId: null, guestTokenHash: { not: null } }] }]
      : [{ customerId: { not: null } }, { customerId: null, guestTokenHash: { not: null } }] }
    : mode === "private" ? { ...baseWhere, ...archiveWhere, customerId: null, guestTokenHash: null, resellerId: { not: null } } : { ...baseWhere, ...archiveWhere };
  const [conversations, unreadNotifications] = await Promise.all([
    db.chatConversation.findMany({ where, orderBy: { updatedAt: "desc" }, take: 50, select: { id: true, subject: true, status: true, archivedAt: true, updatedAt: true, createdAt: true, messages: { orderBy: { createdAt: "desc" }, take: 100, select: { id: true, body: true, createdAt: true, sender: { select: { email: true, role: true } } } }, reseller: { select: { id: true, storeName: true, username: true, userId: true, storeLogoUrl: true } }, customer: { select: { name: true, normalizedPhone: true, userId: true } } } }),
    db.chatNotification.findMany({ where: { userId: user.id, readAt: null }, distinct: ["conversationId"], select: { conversationId: true } }),
  ]);
  const unreadByConversation = Object.fromEntries(unreadNotifications.map(({ conversationId }) => [conversationId, 1]));
  return ok({ conversations: conversations.map((conversation) => ({ ...conversation, messages: [...conversation.messages].reverse() })), unread: unreadNotifications.length, unreadByConversation });
}, ["admin", "super_admin", "reseller", "customer"]);

export const POST = withAuth(async (req: NextRequest, { user }) => {
  const body = await readJson<{ conversationId?: string; body?: string; subject?: string; resellerUsername?: string }>(req);
  const text = body.body?.trim() ?? "";
  if (text.length < 1 || text.length > 2000) return err("Message must be between 1 and 2,000 characters", 422, "invalid_message");
  let conversation = body.conversationId ? await db.chatConversation.findUnique({ where: { id: body.conversationId }, include: { reseller: { select: { id: true, userId: true, status: true, user: { select: { status: true } } } }, customer: { select: { id: true, userId: true } } } }) : null;
  if (body.conversationId && !conversation) return err("Chat not found", 404, "not_found");
  if (conversation) {
    const allowed = isStaff(user.role) || conversation.reseller?.userId === user.id || conversation.customer?.userId === user.id;
    if (!allowed) return err("You cannot access this conversation", 403, "forbidden");
  } else {
    const admins = await adminIds();
    if (user.role === "reseller") {
      const reseller = await db.reseller.findUnique({ where: { userId: user.id }, select: { id: true, status: true, user: { select: { status: true } } } });
      if (!reseller || reseller.status !== "active" || reseller.user.status !== "active" || !admins.length) return err("Support is not available", 503, "support_unavailable");
      conversation = await db.chatConversation.create({ data: { subject: body.subject?.trim() || "Reseller support", createdById: user.id, resellerId: reseller.id }, include: { reseller: { select: { id: true, userId: true, status: true, user: { select: { status: true } } } }, customer: { select: { id: true, userId: true } } } });
    } else if (user.role === "customer") {
      const customer = await db.customer.findUnique({ where: { userId: user.id }, select: { id: true, resellerId: true } });
      if (!customer) return err("Customer profile not found", 422, "profile_missing");
      const username = body.resellerUsername?.trim().toLowerCase();
      const store = username ? await db.reseller.findUnique({ where: { username }, select: { id: true, status: true, user: { select: { status: true } } } }) : null;
      if (username && (!store || store.status !== "active" || store.user.status !== "active")) return err("That storefront is not available", 404, "store_not_found");
      conversation = await db.chatConversation.create({ data: { subject: body.subject?.trim() || "Customer support", createdById: user.id, customerId: customer.id, resellerId: store?.id ?? customer.resellerId ?? null }, include: { reseller: { select: { id: true, userId: true, status: true, user: { select: { status: true } } } }, customer: { select: { id: true, userId: true } } } });
    } else {
      const store = body.resellerUsername?.trim() ? await db.reseller.findUnique({ where: { username: body.resellerUsername.trim().toLowerCase() }, select: { id: true, status: true, user: { select: { status: true } } } }) : null;
      if (!store || store.status !== "active" || store.user.status !== "active") return err("Select an active reseller for this conversation", 422, "reseller_required");
      conversation = await db.chatConversation.create({ data: { subject: body.subject?.trim() || "Reseller support", createdById: user.id, resellerId: store.id }, include: { reseller: { select: { id: true, userId: true, status: true, user: { select: { status: true } } } }, customer: { select: { id: true, userId: true } } } });
    }
  }
  const message = await db.$transaction(async (tx) => {
    const created = await tx.chatMessage.create({ data: { conversationId: conversation!.id, senderId: user.id, body: text }, include: { sender: { select: { email: true, role: true } } } });
    const nextStatus: Status = user.role === "customer" ? "open" : (conversation!.customer || conversation!.guestTokenHash) ? "waiting_customer" : "open";
    await tx.chatConversation.update({ where: { id: conversation!.id }, data: { updatedAt: new Date(), status: nextStatus, archivedAt: null, archivedBy: null } });
    const recipients = new Set<string>();
    const resellerOwnerActive = conversation!.reseller?.userId && conversation!.reseller.status === "active" && conversation!.reseller.user.status === "active";
    if (isStaff(user.role)) {
      if (resellerOwnerActive) recipients.add(conversation!.reseller!.userId);
      else if (conversation!.reseller) for (const id of await adminIds()) recipients.add(id);
      if (conversation!.customer?.userId) recipients.add(conversation!.customer.userId);
    } else if (conversation!.customer?.userId) {
      if (resellerOwnerActive) recipients.add(conversation!.reseller!.userId);
      else for (const id of await adminIds()) recipients.add(id);
    } else if (!conversation!.guestTokenHash) for (const id of await adminIds()) recipients.add(id);
    recipients.delete(user.id);
    if (recipients.size) await tx.chatNotification.createMany({ data: [...recipients].map((userId) => ({ userId, conversationId: conversation!.id, type: "message" })) });
    return created;
  });
  return ok({ conversationId: conversation.id, message }, 201);
}, ["admin", "super_admin", "reseller", "customer"]);

export const PATCH = withAuth(async (req: NextRequest, { user }) => {
  const body = await readJson<{ conversationId?: string; status?: string; action?: string }>(req);
  if (!body.conversationId) return err("A conversation is required", 422, "conversation_required");
  const conversation = await db.chatConversation.findUnique({ where: { id: body.conversationId }, include: { reseller: { select: { userId: true } }, customer: { select: { userId: true } } } });
  if (!conversation) return err("Chat not found", 404, "not_found");
  if (!(isStaff(user.role) || conversation.reseller?.userId === user.id || conversation.customer?.userId === user.id)) return err("You cannot access this conversation", 403, "forbidden");

  if (body.action === "archive" || body.action === "restore") {
    if (!isCustomerSupport(conversation)) return err("Archive actions are available for customer-support threads only", 422, "support_thread_required");
    if (!isStaff(user.role) && conversation.reseller?.userId !== user.id) return err("Only the support owner can archive this thread", 403, "forbidden");
    const archivedAt = body.action === "archive" ? new Date() : null;
    const updated = await db.chatConversation.update({ where: { id: conversation.id }, data: { archivedAt, archivedBy: archivedAt ? user.id : null } });
    await writeAudit({ actorId: user.id, action: body.action === "archive" ? "support_thread_archived" : "support_thread_restored", entityType: "ChatConversation", entityId: conversation.id, oldValue: { archived: Boolean(conversation.archivedAt) }, newValue: { archived: Boolean(updated.archivedAt) } });
    return ok({ conversationId: conversation.id, archivedAt: updated.archivedAt });
  }

  if (!STATUSES.includes(body.status as Status)) return err("A valid conversation status is required", 422, "invalid_status");
  if (body.status === "waiting_customer" && !isStaff(user.role) && conversation.customer?.userId === user.id) return err("Customers cannot set waiting status", 403, "forbidden");
  if (body.status === "resolved" && !isStaff(user.role) && conversation.reseller?.userId !== user.id) return err("Only support staff can resolve this conversation", 403, "forbidden");
  await db.chatConversation.update({ where: { id: conversation.id }, data: { status: body.status } });
  return ok({ conversationId: conversation.id, status: body.status });
}, ["admin", "super_admin", "reseller", "customer"]);

export const DELETE = withAuth(async (req: NextRequest, { user }) => {
  const body = await readJson<{ conversationId?: string; confirmation?: string; expectedUpdatedAt?: string }>(req);
  if (!body.conversationId || body.confirmation !== "DELETE" || !body.expectedUpdatedAt) return err("Confirm the exact support thread and type DELETE", 422, "delete_confirmation_required");
  const expectedUpdatedAt = new Date(body.expectedUpdatedAt);
  if (!Number.isFinite(expectedUpdatedAt.getTime())) return err("Refresh the thread and confirm deletion again", 422, "invalid_delete_snapshot");
  const conversation = await db.chatConversation.findUnique({ where: { id: body.conversationId }, include: { reseller: { select: { userId: true } } } });
  if (!conversation) return err("Chat not found", 404, "not_found");
  if (!isCustomerSupport(conversation)) return err("Only customer-support threads can be permanently deleted here", 422, "support_thread_required");
  if (!(isStaff(user.role) || conversation.reseller?.userId === user.id)) return err("You cannot delete this conversation", 403, "forbidden");
  if (conversation.updatedAt.getTime() !== expectedUpdatedAt.getTime()) return err("New activity occurred. Refresh the thread and review it before deleting.", 409, "conversation_changed");

  let changedDuringDelete = false;
  try {
    await db.$transaction(async (tx) => {
      const [messageCount, notificationCount] = await Promise.all([
        tx.chatMessage.count({ where: { conversationId: conversation.id } }),
        tx.chatNotification.count({ where: { conversationId: conversation.id } }),
      ]);
      const deleted = await tx.chatConversation.deleteMany({ where: { id: conversation.id, updatedAt: expectedUpdatedAt } });
      if (deleted.count !== 1) {
        changedDuringDelete = true;
        throw new Error("conversation_changed");
      }
      await tx.auditLog.create({ data: {
        actorId: user.id,
        action: "support_thread_deleted",
        entityType: "ChatConversation",
        entityId: conversation.id,
        oldValue: JSON.stringify({ status: conversation.status, archived: Boolean(conversation.archivedAt), createdAt: conversation.createdAt.toISOString(), messageCount, notificationCount }),
      } });
    });
  } catch (error) {
    if (changedDuringDelete || (error instanceof Error && error.message === "conversation_changed")) return err("New activity occurred. Refresh the thread and review it before deleting.", 409, "conversation_changed");
    console.error("[api/messages] support-thread deletion failed", error instanceof Error ? error.message : error);
    return err("The conversation could not be deleted. Try again.", 500, "delete_failed");
  }
  return ok({ conversationId: conversation.id, deleted: true });
}, ["admin", "super_admin", "reseller"]);
