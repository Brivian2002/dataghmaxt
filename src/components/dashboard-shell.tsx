import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { DashboardChrome } from "@/components/dash-nav";

interface ShellProps {
  user: { email: string; role: string };
  groups: { group: string; items: { href: string; label: string; icon: string }[] }[];
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

/** Structured dashboard shell - datamart-style chrome shared by admin & reseller. */
export function DashboardShell({ user, groups, title, subtitle, children }: ShellProps) {
  return (
    <DashboardChrome user={user} groups={groups} title={title} subtitle={subtitle}>
      {children}
    </DashboardChrome>
  );
}
