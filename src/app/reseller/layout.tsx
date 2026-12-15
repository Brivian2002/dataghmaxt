import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { DashboardShell } from "@/components/dashboard-shell";

const GROUPS = [
  {
    group: "My business",
    items: [
      { href: "/reseller", label: "Overview", icon: "grid" },
      { href: "/reseller/orders", label: "My Orders", icon: "bag" },
      { href: "/reseller/customers", label: "My Customers", icon: "users" },
      { href: "/reseller/earnings", label: "Earnings", icon: "coin" },
      { href: "/reseller/pricing", label: "My Prices", icon: "cash" },
    ],
  },
];

export const metadata = { title: "Reseller Dashboard" };

export default async function ResellerLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "reseller") redirect(user.role === "super_admin" || user.role === "admin" ? "/admin" : "/login");
  const reseller = await dbReseller(user.id);
  if (!reseller) redirect("/login");

  return (
    <DashboardShell user={user} groups={GROUPS} title={reseller.storeName ?? `@${reseller.username}`} subtitle={`Agent ${reseller.code} · ${(reseller.commissionBp / 100).toFixed(1)}% commission${reseller.status === "pending" ? " · pending approval" : ""}`}>
      {children}
    </DashboardShell>
  );

  async function dbReseller(userId: string) {
    const { db } = await import("@/lib/db");
    return db.reseller.findUnique({ where: { userId } });
  }
}
