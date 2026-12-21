import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { normalizeGhanaPhone } from "@/lib/phone";

const MAX_RECIPIENTS = 200;
const MAX_MESSAGE_LENGTH = 160;
const HUBTEL_BATCH_URL = "https://sms.hubtel.com/v1/messages/batch/simple/send";

function parseCampaignData(value: string | null): Record<string, unknown> {
  try {
    const parsed = value ? JSON.parse(value) : null;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

type CampaignBody = {
  savedCustomerIds?: unknown;
  pastedNumbers?: unknown;
  message?: unknown;
  consentConfirmed?: unknown;
};

async function resellerScope(user: { id: string; role: string }) {
  if (user.role !== "reseller") return null;
  return db.reseller.findUnique({ where: { userId: user.id }, select: { id: true } });
}

export const GET = withAuth(async (_req: NextRequest, { user }) => {
  const reseller = await resellerScope(user);
  if (user.role === "reseller" && !reseller) return err("Reseller profile not found", 404);

  const clientId = process.env.HUBTEL_SMS_CLIENT_ID?.trim();
  const clientSecret = process.env.HUBTEL_SMS_CLIENT_SECRET?.trim();
  const senderId = process.env.HUBTEL_SMS_FROM?.trim() ?? "";
  const providerConfigured = Boolean(clientId && clientSecret && senderId && senderId.length <= 11);
  const [customers, mashupOrders] = await Promise.all([db.customer.findMany({
    where: {
      status: "active",
      ...(reseller ? { resellerId: reseller.id } : {}),
      orders: { some: { paymentStatus: "payment_verified" } },
    },
    select: {
      id: true,
      name: true,
      normalizedPhone: true,
      orders: {
        where: { paymentStatus: "payment_verified" },
        select: { createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
    },
    orderBy: { createdAt: "desc" },
    take: 1000,
  }), db.mashupOrder.findMany({
    where: { paymentStatus: "payment_verified", ...(reseller ? { resellerId: reseller.id } : {}) },
    select: { id: true, customerPhone: true, recipient: true, recipientName: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 1000,
  })]);
  const buyerMap = new Map<string, { id: string; name: string | null; phone: string; lastPurchaseAt: Date | null }>();
  for (const customer of customers) {
    const phone = normalizeGhanaPhone(customer.normalizedPhone);
    if (!phone) continue;
    buyerMap.set(phone, { id: customer.id, name: customer.name, phone, lastPurchaseAt: customer.orders[0]?.createdAt ?? null });
  }
  for (const order of mashupOrders) {
    const phone = normalizeGhanaPhone(order.customerPhone || order.recipient);
    if (!phone) continue;
    const prior = buyerMap.get(phone);
    buyerMap.set(phone, {
      id: prior?.id ?? `mashup:${order.id}`,
      name: prior?.name ?? order.recipientName,
      phone,
      lastPurchaseAt: !prior?.lastPurchaseAt || order.createdAt > prior.lastPurchaseAt ? order.createdAt : prior.lastPurchaseAt,
    });
  }
  const campaigns = await db.auditLog.findMany({
    where: { entityType: "sms_campaign", ...(reseller ? { entityId: reseller.id } : {}) },
    select: { id: true, createdAt: true, newValue: true },
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  return ok({
    providerConfigured,
    senderId: providerConfigured ? senderId : "",
    customers: [...buyerMap.values()]
      .sort((a, b) => (b.lastPurchaseAt?.getTime() ?? 0) - (a.lastPurchaseAt?.getTime() ?? 0))
      .slice(0, 1000),
    campaigns: campaigns.map((campaign) => ({ id: campaign.id, createdAt: campaign.createdAt, data: parseCampaignData(campaign.newValue) })),
  });
}, ["admin", "super_admin", "reseller"]);

export const POST = withAuth(async (req: NextRequest, { user }) => {
  const body = await readJson<CampaignBody>(req);
  if (body.consentConfirmed !== true) return err("Confirm that recipients expect these messages and have not opted out", 422, "consent_required");
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message || message.length > MAX_MESSAGE_LENGTH) return err(`Message must be between 1 and ${MAX_MESSAGE_LENGTH} characters`, 422, "invalid_message");

  const rawIds = Array.isArray(body.savedCustomerIds) ? body.savedCustomerIds : [];
  if (rawIds.length > MAX_RECIPIENTS || rawIds.some((id) => typeof id !== "string")) return err(`Choose no more than ${MAX_RECIPIENTS} recipients per send`, 422, "recipient_limit");
  const ids = [...new Set(rawIds as string[])];
  const mashupIds = ids.filter((id) => id.startsWith("mashup:")).map((id) => id.slice("mashup:".length));
  const customerIds = ids.filter((id) => !id.startsWith("mashup:"));
  const pastedText = typeof body.pastedNumbers === "string" ? body.pastedNumbers : "";
  const pastedEntries = pastedText.split(/[\r\n,;]+/).map((value) => value.trim()).filter(Boolean);
  if (pastedEntries.length > MAX_RECIPIENTS) return err(`Paste no more than ${MAX_RECIPIENTS} numbers per send`, 422, "recipient_limit");

  const invalidNumbers = pastedEntries.filter((value) => !normalizeGhanaPhone(value));
  if (invalidNumbers.length) return ok({ error: "Review invalid Ghana phone numbers before sending", invalidNumbers: invalidNumbers.slice(0, 12) }, 422);

  const reseller = await resellerScope(user);
  if (user.role === "reseller" && !reseller) return err("Reseller profile not found", 404);
  const [savedCustomers, savedMashupOrders] = await Promise.all([customerIds.length ? db.customer.findMany({
    where: {
      id: { in: customerIds },
      status: "active",
      ...(reseller ? { resellerId: reseller.id } : {}),
      orders: { some: { paymentStatus: "payment_verified" } },
    },
    select: { id: true, normalizedPhone: true },
  }) : [], mashupIds.length ? db.mashupOrder.findMany({
    where: { id: { in: mashupIds }, paymentStatus: "payment_verified", ...(reseller ? { resellerId: reseller.id } : {}) },
    select: { id: true, customerPhone: true, recipient: true },
  }) : []]);
  if (savedCustomers.length !== customerIds.length || savedMashupOrders.length !== mashupIds.length) return err("One or more selected buyer records are unavailable", 422, "invalid_customer_selection");

  const normalized = new Set<string>();
  for (const customer of savedCustomers) {
    const phone = normalizeGhanaPhone(customer.normalizedPhone);
    if (phone) normalized.add(phone);
  }
  for (const order of savedMashupOrders) {
    const phone = normalizeGhanaPhone(order.customerPhone || order.recipient);
    if (phone) normalized.add(phone);
  }
  for (const entry of pastedEntries) {
    const phone = normalizeGhanaPhone(entry);
    if (phone) normalized.add(phone);
  }
  const recipients = [...normalized];
  if (!recipients.length) return err("Select buyers or paste valid phone numbers", 422, "no_recipients");
  if (recipients.length > MAX_RECIPIENTS) return err(`Choose no more than ${MAX_RECIPIENTS} unique recipients per send`, 422, "recipient_limit");

  const clientId = process.env.HUBTEL_SMS_CLIENT_ID?.trim();
  const clientSecret = process.env.HUBTEL_SMS_CLIENT_SECRET?.trim();
  const senderId = process.env.HUBTEL_SMS_FROM?.trim() ?? "";
  if (!clientId || !clientSecret || !senderId || senderId.length > 11) {
    return err("SMS sending is not configured. Add valid Hubtel credentials and an approved sender ID.", 503, "sms_not_configured");
  }

  const authorization = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const response = await fetch(HUBTEL_BATCH_URL, {
    method: "POST",
    headers: { Authorization: `Basic ${authorization}`, "Content-Type": "application/json" },
    body: JSON.stringify({ From: senderId, Recipients: recipients.map((phone) => phone.slice(1)), Content: message }),
    signal: AbortSignal.timeout(25_000),
    cache: "no-store",
  });
  const result = await response.json().catch(() => ({})) as {
    status?: number;
    statusDescription?: string;
    batchId?: string;
    data?: Array<{ recipient?: string; messageId?: string }>;
  };
  const accepted = response.ok && result.status === 0;
  const detail = result.statusDescription?.slice(0, 200) ?? `Hubtel returned HTTP ${response.status}`;

  await db.auditLog.create({
    data: {
      actorId: user.id,
      action: accepted ? "sms_campaign_submitted" : "sms_campaign_rejected",
      entityType: "sms_campaign",
      entityId: reseller?.id ?? null,
      newValue: JSON.stringify({
        provider: "hubtel",
        batchId: result.batchId ?? null,
        messageIds: (result.data ?? []).map((item) => item.messageId).filter((id): id is string => Boolean(id)),
        requested: recipients.length,
        accepted: accepted ? (result.data?.length ?? recipients.length) : 0,
        status: accepted ? "submitted" : "rejected",
        providerStatus: result.status ?? response.status,
        at: new Date().toISOString(),
      }),
    },
  }).catch(() => null);

  if (!accepted) return err(`Hubtel did not accept this campaign: ${detail}`, response.status >= 400 ? 502 : 422, "provider_rejected");
  return ok({
    accepted: true,
    batchId: result.batchId ?? null,
    submittedCount: result.data?.length ?? recipients.length,
    recipientCount: recipients.length,
    status: "submitted",
    note: "Hubtel accepted the batch for processing; this does not confirm handset delivery.",
  }, 201);
}, ["admin", "super_admin", "reseller"]);
