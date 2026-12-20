import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/auth";
import { err, ok, readJson, withPublic } from "@/lib/api";

function normalizePhone(raw: string) {
  const compact = raw.trim().replace(/[\s().-]/g, "");
  if (/^0\d{9}$/.test(compact)) return `+233${compact.slice(1)}`;
  if (/^233\d{9}$/.test(compact)) return `+${compact}`;
  if (/^\+233\d{9}$/.test(compact)) return compact;
  return "";
}

async function adminIds() {
  const admins = await db.user.findMany({ where: { role: { in: ["admin", "super_admin"] }, status: "active" }, select: { id: true }, take: 20 });
  return admins.map((admin) => admin.id);
}

export const POST = withPublic(async (req: NextRequest) => {
  const body = await readJson<{ name?: string; whatsapp?: string; report?: string; store?: string }>(req);
  const name = body.name?.trim() ?? "";
  const normalizedPhone = normalizePhone(body.whatsapp ?? "");
  const report = body.report?.trim() ?? "";
  if (name.length < 2 || name.length > 100) return err("Enter your name", 422, "name_required");
  if (!normalizedPhone) return err("Enter a valid Ghana WhatsApp number", 422, "whatsapp_required");
  if (report.length < 5 || report.length > 2000) return err("Tell us briefly what you need help with", 422, "report_required");

  const reseller = body.store?.trim()
    ? await db.reseller.findUnique({ where: { username: body.store.trim() }, select: { id: true, userId: true, status: true, storeName: true } })
    : null;
  if (body.store?.trim() && (!reseller || reseller.status !== "active")) return err("That storefront is not available", 404, "store_not_found");
  const resellerId = reseller?.id ?? null;
  const recipients = reseller ? [reseller.userId] : await adminIds();
  if (!recipients.length) return err("Support is temporarily unavailable", 503, "support_unavailable");

  const result = await db.$transaction(async (tx) => {
    const existingCustomer = await tx.customer.findUnique({ where: { normalizedPhone }, select: { id: true, userId: true } });
    let userId = existingCustomer?.userId ?? null;
    if (!userId) {
      const email = `support.${normalizedPhone.replace("+", "")}@guest.dataghmart.local`;
      const user = await tx.user.create({ data: { email, passwordHash: hashPassword(randomBytes(32).toString("hex")), role: "customer", status: "active" }, select: { id: true } });
      userId = user.id;
    }
    const customer = existingCustomer
      ? await tx.customer.update({ where: { id: existingCustomer.id }, data: { name, userId, status: "active" }, select: { id: true } })
      : await tx.customer.create({ data: { normalizedPhone, name, userId }, select: { id: true } });
    const conversation = await tx.chatConversation.findFirst({ where: { customerId: customer.id, resellerId, status: "open" }, orderBy: { updatedAt: "desc" }, select: { id: true } });
    const activeConversation = conversation ?? await tx.chatConversation.create({ data: { subject: reseller ? `${reseller.storeName ?? "Store"} customer support` : "Main store customer support", createdById: userId!, customerId: customer.id, resellerId }, select: { id: true } });
    const message = await tx.chatMessage.create({ data: { conversationId: activeConversation.id, senderId: userId!, body: report } });
    await tx.chatConversation.update({ where: { id: activeConversation.id }, data: { updatedAt: new Date() } });
    await tx.chatNotification.createMany({ data: recipients.filter((id) => id !== userId).map((userId) => ({ userId, conversationId: activeConversation.id, type: "customer_message" })) });
    return { conversationId: activeConversation.id, messageId: message.id };
  });

  return ok({ ok: true, ...result, destination: reseller ? reseller.storeName ?? "store support" : "main store support" }, 201);
});
