import { db } from "@/lib/db";
import { WhatsAppWidget } from "@/components/whatsapp-widget";

export default async function ResellerPublicLayout({ children, params }: { children: React.ReactNode; params: Promise<{ username: string }> }) {
  const { username } = await params;
  const reseller = await db.reseller.findUnique({
    where: { username: username.toLowerCase() },
    include: { user: { select: { status: true } } },
  });
  const active = reseller?.status === "active" && reseller.user.status === "active";
  return <>{children}{active && reseller ? <WhatsAppWidget store={{ username: reseller.username, name: reseller.storeName ?? `@${reseller.username}`, logoUrl: reseller.storeLogoUrl, whatsapp: reseller.storeWhatsApp, supportPhone: reseller.storeSupportPhone }} /> : null}</>;
}
