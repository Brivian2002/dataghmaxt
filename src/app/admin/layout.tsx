import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { DashboardShell } from "@/components/dashboard-shell";

const GROUPS = [
  {
    group: "Overview",
    items: [
      { href: "/admin", label: "Dashboard", icon: "📊" },
      { href: "/admin/catalogue", label: "Product Comparison", icon: "🗂️" },
    ],
  },
  {
    group: "Suppliers",
    items: [
      { href: "/admin/suppliers", label: "Supplier Management", icon: "🏬" },
      { href: "/admin/wallets", label: "Supplier Wallets", icon: "👛" },
      { href: "/admin/routing", label: "Routing & Allocation", icon: "🧭" },
    ],
  },
  {
    group: "Commerce",
    items: [
      { href: "/admin/orders", label: "Orders", icon: "📦" },
      { href: "/admin/payments", label: "Transactions", icon: "💳" },
    ],
  },
  {
    group: "System",
    items: [{ href: "/admin/audit", label: "Audit Logs", icon: "🧾" }],
  },
];

export const metadata = { title: "Super Admin" };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "super_admin" && user.role !== "admin") redirect("/login");

  return (
    <DashboardShell user={user} groups={GROUPS} title="Super Admin" subtitle="Platform control, supplier configuration, routing and financial records">
      {children}
    </DashboardShell>
  );
}
