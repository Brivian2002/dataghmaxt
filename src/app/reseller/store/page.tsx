import { db } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { StoreSettingsForm } from "@/components/store-settings-form";

export const metadata = { title: "Store Settings" };

export default async function ResellerStoreSettingsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  const reseller = await db.reseller.findUnique({ where: { userId: user.id } });
  if (!reseller || reseller.status === "suspended") redirect("/login");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-white">Store settings</h1>
        <p className="mt-1 text-sm text-slate-400">
          Your dashboard and public storefront run under your own brand - name, URL, logo, WhatsApp and about text.
          Customers buy from YOUR store; fulfilment and payments stay on DataGHmart infrastructure.
        </p>
      </div>
      <StoreSettingsForm
        initial={{
          storeName: reseller.storeName ?? "",
          username: reseller.username,
          storeTagline: reseller.storeTagline ?? "",
          storeWhatsApp: reseller.storeWhatsApp ?? "",
          storeLogoUrl: reseller.storeLogoUrl ?? "",
          storeAbout: reseller.storeAbout ?? "",
          storeSupportPhone: reseller.storeSupportPhone ?? "",
        }}
      />
    </div>
  );
}
