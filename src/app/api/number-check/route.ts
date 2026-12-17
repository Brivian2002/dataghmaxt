import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { normalizeGhanaPhone, detectNetwork, NETWORK_LABELS } from "@/lib/phone";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { phone?: string };
  const phone = normalizeGhanaPhone(body.phone ?? "");
  if (!phone) return NextResponse.json({ error: "Enter a valid Ghana recipient number." }, { status: 422 });
  const customer = await db.customer.findUnique({ where: { normalizedPhone: phone }, include: { orders: { select: { id: true, supplierStatus: true }, take: 50 } } });
  const orderCount = customer?.orders.length ?? 0;
  const firstTime = orderCount === 0;
  const network = detectNetwork(phone);
  return NextResponse.json({ ok: true, firstTime, orderCount, network: network ? NETWORK_LABELS[network] : null, validationWindow: firstTime ? "First delivery may need a little longer while the recipient is validated." : "Recognized recipient — repeat delivery is normally accepted faster.", recommendation: firstTime ? "Start with a small 1GB bundle to confirm the line." : "You can continue with your selected bundle." });
}
