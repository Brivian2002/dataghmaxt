import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { DashboardShell } from "@/components/dashboard-shell";
import { AdminPaymentAutoVerifier } from "@/components/admin-payment-auto-verifier";

const GROUPS = [
  {
    group: "Overview",
    items: [
      { href: "/admin", label: "Dashboard", icon: "grid" },
      { href: "/admin/daily", label: "Operations", icon: "file" },
      { href: "/admin/ads", label: "Promotions", icon: "megaphone" },
      { href: "/admin/marketplace", label: "Marketplace", icon: "store" },
      { href: "/admin/products", label: "Products", icon: "box" },
      { href: "/admin/resellers", label: "Resellers", icon: "users" },
    ],
  },
  {
    group: "Communication",
    items: [
      { href: "/admin/messages", label: "Messages", icon: "file" },
      { href: "/admin/support", label: "Support", icon: "file" },
    ],
  },
  {
    group: "Catalogue",
    items: [
      { href: "/admin/network-availability", label: "Network availability", icon: "activity" },
      { href: "/admin/catalogue", label: "Catalogue", icon: "layers" },
      { href: "/admin/suppliers", label: "Suppliers", icon: "store" },
      { href: "/admin/wallets", label: "Wallets", icon: "wallet" },
      { href: "/admin/routing", label: "Routing", icon: "route" },
    ],
  },
  {
    group: "Commerce",
    items: [
      { href: "/admin/orders", label: "Orders", icon: "bag" },
      { href: "/admin/payments", label: "Payments", icon: "cash" },
      { href: "/admin/withdrawals", label: "Withdrawals", icon: "coin" },
      { href: "/admin/platform-payouts", label: "Payouts", icon: "wallet" },
    ],
  },
  {
    group: "Services",
    items: [
      { href: "/admin/delivery-tracker", label: "Delivery", icon: "activity" },
      { href: "/admin/checkers", label: "Checkers", icon: "file" },
      { href: "/admin/bulk", label: "Bulk", icon: "box" },
    ],
  },
  {
    group: "System",
    items: [
      { href: "/admin/audit", label: "Audit", icon: "file" },
      { href: "/admin/docs", label: "Guide", icon: "file" },
    ],
  },
];

export const metadata = { title: "Super Admin", robots: { index: false, follow: false, googleBot: { index: false, follow: false } } };

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "super_admin" && user.role !== "admin") redirect("/login");

  return (
    <DashboardShell user={user} groups={GROUPS} title="Super Admin" subtitle="Operations · catalogue · finance">
      <AdminPaymentAutoVerifier />
      {children}
    </DashboardShell>
  );
}
