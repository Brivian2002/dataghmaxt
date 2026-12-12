export const dynamic = "force-dynamic";

import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { DashboardShell } from "@/components/dashboard-shell";

const GROUPS = [
  {
    group: "My business",
    items: [
      { href: "/reseller", label: "Overview", icon: "📊" },
      { href: "/reseller/orders", label: "My Orders", icon: "📦" },
      { href: "/reseller/customers", label: "My Customers", icon: "👥" },
      { href: "/reseller/earnings", label: "Earnings", icon: "💰" },
    ],
  },
];

export const metadata = { title: "Reseller Dashboard" };

export default async function ResellerLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "reseller") redirect(user.role === "super_admin" || user.role === "admin" ? "/admin" : "/login");
  const reseller = await db.reseller.findUnique({ where: { userId: user.id } });
  if (!reseller) redirect("/login");

  return (
    <DashboardShell user={user} groups={GROUPS} title="Reseller Dashboard" subtitle={`Agent code ${reseller.code} · commission ${(reseller.commissionBp / 100).toFixed(1)}% on completed orders`}>
      {children}
    </DashboardShell>
  );
}
