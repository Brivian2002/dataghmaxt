import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { normalizeGhanaPhone, detectNetwork, NETWORK_LABELS } from "@/lib/phone";
import { developerVerifyNumber } from "@/lib/datamart";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { phone?: string };
  const phone = normalizeGhanaPhone(body.phone ?? "");
  if (!phone) return NextResponse.json({ error: "Enter a valid Ghana recipient number." }, { status: 422 });
  const customer = await db.customer.findUnique({ where: { normalizedPhone: phone }, include: { orders: { select: { id: true, supplierStatus: true }, take: 50 } } });
  const orderCount = customer?.orders.length ?? 0;
  const firstTime = orderCount === 0;
  const network = detectNetwork(phone);
  const live = await developerVerifyNumber(phone).catch(() => null);
  if (live?.ok && live.data) {
    const checked = live.data;
    const liveFirst = checked.recommendation === "activate_first";
    return NextResponse.json({
      ok: true,
      firstTime: liveFirst,
      orderCount,
      network: checked.network || (network ? NETWORK_LABELS[network] : null),
      servable: checked.servable ?? null,
      liveChecked: true,
      validationWindow: checked.message || (liveFirst ? "This number may need activation first. Allow up to 72 hours before delivery is fully accepted." : "Verified recipient — delivery can continue normally."),
      recommendation: checked.recommendation === "activate_first" ? "Activate this number first, or choose sell_any if you understand the longer validation window." : "You can continue with your selected bundle.",
    });
  }
  return NextResponse.json({ ok: true, firstTime, orderCount, liveChecked: false, network: network ? NETWORK_LABELS[network] : null, validationWindow: firstTime ? "First delivery may need a little longer while the recipient is validated." : "Recognized recipient — repeat delivery is normally accepted faster.", recommendation: firstTime ? "Start with a small 1GB bundle to confirm the line." : "You can continue with your selected bundle." });
}
