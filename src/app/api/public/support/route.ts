import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { err, ok, readJson, withPublic } from "@/lib/api";

const GUEST_TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 30;

function normalizePhone(raw: string) {
  const compact = raw.trim().replace(/[\s().-]/g, "");
  if (/^0\d{9}$/.test(compact)) return `+233${compact.slice(1)}`;
  if (/^233\d{9}$/.test(compact)) return `+${compact}`;
  if (/^\+233\d{9}$/.test(compact)) return compact;
  return "";
}
function tokenHash(token: string) { return createHash("sha256").update(token).digest("hex"); }
function hashesMatch(a: string, b: string) {
  const left = Buffer.from(a, "hex"); const right = Buffer.from(b, "hex");
  return left.length === right.length && timingSafeEqual(left, right);
}
function serializeConversation(conversation: { id: string; subject: string; status: string; updatedAt: Date; messages: Array<{ id: string; body: string; createdAt: Date; sender: { role: string } }> }) {
  return { id: conversation.id, subject: conversation.subject, status: conversation.status, updatedAt: conversation.updatedAt, messages: [...conversation.messages].reverse().map((message) => ({ id: message.id, body: message.body, createdAt: message.createdAt, sender: { role: message.sender.role } })) };
}
async function adminIds() {
  const admins = await db.user.findMany({ where: { role: { in: ["admin", "super_admin"] }, status: "active" }, select: { id: true }, take: 20 });
  return admins.map((admin) => admin.id);
}
async function guestConversation(req: NextRequest) {
  const conversationId = req.nextUrl.searchParams.get("conversationId")?.trim();
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? "";
  if (!conversationId || !token || token.length < 32) return null;
  const conversation = await db.chatConversation.findUnique({ where: { id: conversationId }, select: { id: true, subject: true, status: true, updatedAt: true, guestTokenHash: true, guestTokenExpiresAt: true, messages: { orderBy: { createdAt: "desc" }, take: 100, select: { id: true, body: true, createdAt: true, sender: { select: { role: true } } } } } });
  if (!conversation?.guestTokenHash || (conversation.guestTokenExpiresAt && conversation.guestTokenExpiresAt <= new Date())) return null;
  return hashesMatch(conversation.guestTokenHash, tokenHash(token)) ? conversation : null;
}

export const POST = withPublic(async (req: NextRequest) => {
  const body = await readJson<{ name?: string; whatsapp?: string; report?: string; resellerUsername?: string; store?: string; conversationId?: string }>(req);
  const guestToken = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? "";
  const name = body.name?.trim() ?? "";
  const normalizedPhone = normalizePhone(body.whatsapp ?? "");
  const report = body.report?.trim() ?? "";
  if (name.length < 2 || name.length > 100) return err("Enter your name", 422, "name_required");
  if (!normalizedPhone) return err("Enter a valid Ghana phone number", 422, "whatsapp_required");
  if (report.length < 1 || report.length > 2000) return err("Tell us briefly what you need help with", 422, "report_required");
  const username = (body.resellerUsername ?? body.store ?? "").trim().toLowerCase();
  const reseller = username ? await db.reseller.findUnique({ where: { username }, select: { id: true, userId: true, status: true, storeName: true, username: true, user: { select: { status: true } } } }) : null;
  if (username && (!reseller || reseller.status !== "active" || reseller.user.status !== "active")) return err("That storefront is not available", 404, "store_not_found");
  const recipients = reseller ? [reseller.userId] : await adminIds();
  if (!recipients.length) return err("Support is temporarily unavailable", 503, "support_unavailable");

  const rawToken = randomBytes(32).toString("base64url");
  const result = await db.$transaction(async (tx) => {
    const activeConversation = body.conversationId && guestToken
      ? await tx.chatConversation.findUnique({ where: { id: body.conversationId }, select: { id: true, guestTokenHash: true, guestTokenExpiresAt: true, createdById: true, resellerId: true } })
      : null;
    const canContinue = Boolean(activeConversation && activeConversation.resellerId === (reseller?.id ?? null) && activeConversation.guestTokenHash && (!activeConversation.guestTokenExpiresAt || activeConversation.guestTokenExpiresAt > new Date()) && hashesMatch(activeConversation.guestTokenHash, tokenHash(guestToken)));
    if (body.conversationId && !canContinue) return { kind: "invalid" as const };
    let userId: string;
    if (canContinue) {
      userId = activeConversation!.createdById;
    } else {
      // Guest threads deliberately do not create a Customer record: normalizedPhone
      // is unique on Customer, while the same phone may open several threads.
      // Use an opaque unique internal identity rather than putting the phone in an
      // email address (which also previously caused unique-constraint failures).
      const email = `guest.${randomBytes(24).toString("hex")}@guest.dataghmart.local`;
      const user = await tx.user.create({ data: { email, passwordHash: hashPassword(randomBytes(32).toString("hex")), role: "customer", status: "active" }, select: { id: true } });
      userId = user.id;
    }
    const conversation = canContinue
      ? activeConversation!
      : await tx.chatConversation.create({ data: { subject: `${name} (${normalizedPhone}) — ${reseller ? `${reseller.storeName ?? "Store"} customer support` : "Main store customer support"}`, createdById: userId, resellerId: reseller?.id ?? null, status: "open", guestTokenHash: tokenHash(rawToken), guestTokenExpiresAt: new Date(Date.now() + GUEST_TOKEN_TTL_MS) }, select: { id: true } });
    const message = await tx.chatMessage.create({ data: { conversationId: conversation.id, senderId: userId, body: report }, select: { id: true } });
    await tx.chatConversation.update({ where: { id: conversation.id }, data: { updatedAt: new Date(), status: "open", archivedAt: null, archivedBy: null, ...(canContinue ? { guestTokenHash: tokenHash(rawToken), guestTokenExpiresAt: new Date(Date.now() + GUEST_TOKEN_TTL_MS) } : {}) } });
    const uniqueRecipients = [...new Set(recipients)].filter((id) => id !== userId);
    if (uniqueRecipients.length) await tx.chatNotification.createMany({ data: uniqueRecipients.map((userId) => ({ userId, conversationId: conversation.id, type: "customer_message" })) });
    return { kind: "ok" as const, conversationId: conversation.id, messageId: message.id, token: rawToken };
  });
  if (result.kind === "invalid") return err("This support link is invalid or expired", 401, "invalid_guest_access");
  return ok({ ok: true, ...result, destination: reseller ? reseller.storeName ?? "store support" : "main store support" }, 201);
});

export const GET = withPublic(async (req: NextRequest) => {
  const conversation = await guestConversation(req);
  if (!conversation) return err("This support link is invalid or expired", 401, "invalid_guest_access");
  return ok({ conversation: serializeConversation(conversation) });
});

export const PATCH = withPublic(async (req: NextRequest) => {
  const conversation = await guestConversation(req);
  if (!conversation) return err("This support link is invalid or expired", 401, "invalid_guest_access");
  const body = await readJson<{ body?: string }>(req);
  const text = body.body?.trim() ?? "";
  if (text.length < 1 || text.length > 2000) return err("Message must be between 1 and 2,000 characters", 422, "invalid_message");
  const stored = await db.chatConversation.findUnique({ where: { id: conversation.id }, select: { createdById: true, resellerId: true } });
  if (!stored?.createdById) return err("Support thread is unavailable", 404, "not_found");
  const reseller = stored.resellerId ? await db.reseller.findUnique({ where: { id: stored.resellerId }, select: { userId: true, status: true, user: { select: { status: true } } } }) : null;
  const recipients = reseller?.status === "active" && reseller.user.status === "active" ? [reseller.userId] : await adminIds();
  const message = await db.$transaction(async (tx) => {
    const created = await tx.chatMessage.create({ data: { conversationId: conversation.id, senderId: stored.createdById!, body: text }, select: { id: true, body: true, createdAt: true } });
    await tx.chatConversation.update({ where: { id: conversation.id }, data: { status: "open", updatedAt: new Date(), archivedAt: null, archivedBy: null } });
    const uniqueRecipients = [...new Set(recipients)].filter((id) => id !== stored.createdById);
    if (uniqueRecipients.length) await tx.chatNotification.createMany({ data: uniqueRecipients.map((userId) => ({ userId, conversationId: conversation.id, type: "customer_message" })) });
    return created;
  });
  return ok({ conversationId: conversation.id, message }, 201);
});
