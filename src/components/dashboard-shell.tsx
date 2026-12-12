import Link from "next/link";
import { Logo } from "@/components/ui";
import { DashNav, SignOutButton, type NavGroup } from "@/components/dash-nav";

interface ShellProps {
  user: { email: string; role: string };
  groups: NavGroup[];
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

/** Structured dashboard shell: navy sidebar + gold accents, shared by admin & reseller. */
export function DashboardShell({ user, groups, title, subtitle, children }: ShellProps) {
  return (
    <div className="flex min-h-screen bg-brand-mist">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-brand-navy p-4 lg:flex">
        <Link href="/" className="px-2 py-3"><Logo size="sm" onDark /></Link>
        <div className="mt-4 flex-1 lg:overflow-y-auto">
          <DashNav groups={groups} />
        </div>
        <div className="border-t border-white/10 pt-3">
          <p className="px-3 text-xs font-semibold text-brand-fog">{user.email}</p>
          <p className="px-3 text-[10px] uppercase tracking-wider text-brand-fog/70">{user.role.replace("_", " ")}</p>
          <div className="mt-2 px-2"><SignOutButton /></div>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <div className="bg-brand-navy px-4 py-3 lg:hidden">
          <Link href="/"><Logo size="sm" onDark /></Link>
          <div className="mt-3"><DashNav groups={groups} /></div>
        </div>

        <header className="border-b border-brand-line/70 bg-white px-4 py-5 sm:px-8">
          <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-2xl font-extrabold text-brand-navy">{title}</h1>
              {subtitle ? <p className="mt-1 text-sm text-brand-muted">{subtitle}</p> : null}
            </div>
            <div className="hidden lg:block"><SignOutButton /></div>
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 py-8 sm:px-8">{children}</main>
      </div>
    </div>
  );
}
