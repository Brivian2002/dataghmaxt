import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { DashboardShell } from "@/components/dashboard-shell";

/**
 * White-label agent dashboard: the chrome (name, logo, storefront link) comes
 * from the reseller's own store settings - never the DataGHmart brand. Only a
 * The reseller dashboard uses only the reseller's own identity.
 */
const GROUPS = [
  {
    group: "My business",
    items: [
      { href: "/reseller", label: "Overview", icon: "grid" },
      { href: "/reseller/orders", label: "My Orders", icon: "bag" },
      { href: "/reseller/customers", label: "My Customers", icon: "users" },
      { href: "/reseller/team", label: "My Team", icon: "layers" },
      { href: "/reseller/messages", label: "Admin Messages", icon: "file" },
      { href: "/reseller/support", label: "Customer Support", icon: "file" },
    ],
  },
  {
    group: "Money",
    items: [
      { href: "/reseller/earnings", label: "Earnings", icon: "coin" },
      { href: "/reseller/withdraw", label: "Withdraw", icon: "wallet" },
      { href: "/reseller/pricing", label: "My Prices", icon: "cash" },
    ],
  },
  {
    group: "My store",
    items: [
      { href: "/reseller/store", label: "Store Settings", icon: "store" },
      { href: "/reseller/marketplace", label: "Marketplace", icon: "box" },
    ],
  },
];

export const metadata = { title: "Store Dashboard" };

export default async function ResellerLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "reseller") redirect(user.role === "super_admin" || user.role === "admin" ? "/admin" : "/login");
  const { db } = await import("@/lib/db");
  const reseller = await db.reseller.findUnique({ where: { userId: user.id } });
  if (!reseller) redirect("/login");

  const storeName = reseller.storeName ?? `@${reseller.username}`;
  const initials =
    storeName.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "S";

  return (
    <DashboardShell
      user={user}
      groups={GROUPS}
      title={storeName}
      subtitle={`Store /${reseller.username} · Agent ${reseller.code} · ${(reseller.commissionBp / 100).toFixed(1)}% commission${reseller.status === "pending" ? " · pending approval" : ""}`}
      brand={{
        name: storeName,
        logoUrl: reseller.storeLogoUrl,
        initials,
        homeHref: `/${reseller.username}`,
      }}
    >
      {reseller.status === "pending" ? (
        <div className="mb-6 rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-sm font-semibold text-amber-200">
          Your store is awaiting Super Admin approval. Set up your store name, logo and WhatsApp while you wait —
          the public storefront activates the moment you are approved.
        </div>
      ) : null}
      {children}
    </DashboardShell>
  );
}
