import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { DashboardChrome, type DashboardBrand, type NavGroup } from "@/components/dash-nav";

interface ShellProps {
  user: { email: string; role: string };
  groups: NavGroup[];
  title: string;
  subtitle?: string;
  /** White-label brand override (agent dashboards pass their store identity). */
  brand?: DashboardBrand;
  children: React.ReactNode;
}

/** Structured dashboard shell - datamart-style chrome shared by admin & reseller. */
export function DashboardShell({ user, groups, title, subtitle, brand, children }: ShellProps) {
  return (
    <DashboardChrome user={user} groups={groups} title={title} subtitle={subtitle} brand={brand}>
      {children}
    </DashboardChrome>
  );
}
