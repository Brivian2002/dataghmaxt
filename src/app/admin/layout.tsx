import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { DashboardShell } from "@/components/dashboard-shell";
import { AdminPaymentAutoVerifier } from "@/components/admin-payment-auto-verifier";

const GROUPS = [
  {
    group: "Overview",
    items: [
      { href: "/admin", label: "Dashboard", icon: "grid" },
      { href: "/admin/daily", label: "Daily Operations", icon: "file" },
      { href: "/admin/ads", label: "Ads & Announcements", icon: "megaphone" },
      { href: "/admin/marketplace", label: "Marketplace", icon: "store" },
      { href: "/admin/products", label: "Store Products", icon: "box" },
      { href: "/admin/resellers", label: "Agents & Approvals", icon: "users" },
      { href: "/admin/messages", label: "Reseller Messages", icon: "file" },
      { href: "/admin/support", label: "Customer Support", icon: "file" },
    ],
  },
  {
    group: "Catalogue",
    items: [
      { href: "/admin/catalogue", label: "Catalogue", icon: "layers" },
      { href: "/admin/suppliers", label: "Suppliers", icon: "store" },
      { href: "/admin/wallets", label: "Supplier Wallets", icon: "wallet" },
      { href: "/admin/routing", label: "Routing", icon: "route" },
    ],
  },
  {
    group: "Commerce",
    items: [
      { href: "/admin/orders", label: "Orders", icon: "bag" },
      { href: "/admin/payments", label: "Transactions", icon: "cash" },
      { href: "/admin/withdrawals", label: "Agent Withdrawals", icon: "coin" },
      { href: "/admin/platform-payouts", label: "Payouts", icon: "wallet" },
    ],
  },
  {
    group: "Services",
    items: [
      { href: "/admin/delivery-tracker", label: "Delivery tracker", icon: "activity" },
      { href: "/admin/checkers", label: "Result Checkers", icon: "file" },
      { href: "/admin/bulk", label: "Bulk Purchase", icon: "box" },
    ],
  },
  {
    group: "System",
    items: [
      { href: "/admin/audit", label: "Audit Logs", icon: "file" },
      { href: "/admin/docs", label: "Admin Guide", icon: "file" },
    ],
  },
];

export const metadata = { title: "Super Admin" };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "super_admin" && user.role !== "admin") redirect("/login");

  return (
    <DashboardShell user={user} groups={GROUPS} title="Super Admin" subtitle="Store control, catalogue, routing and finances">
      <AdminPaymentAutoVerifier />
      {children}
    </DashboardShell>
  );
}
