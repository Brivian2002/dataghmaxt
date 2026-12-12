"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

export interface NavItem {
  href: string;
  label: string;
  icon: string;
}

export interface NavGroup {
  group: string;
  items: NavItem[];
}

/** Sidebar nav with gold active states; collapses to a horizontal scroll bar on mobile. */
export function DashNav({ groups }: { groups: NavGroup[] }) {
  const pathname = usePathname();

  return (
    <nav className="flex gap-1 overflow-x-auto lg:flex-col lg:gap-4 lg:overflow-visible">
      {groups.map((g) => (
        <div key={g.group} className="shrink-0 lg:shrink">
          <p className="hidden px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.16em] text-brand-fog/70 lg:block">{g.group}</p>
          <div className="flex gap-1 lg:flex-col">
            {g.items.map((item) => {
              const active = pathname === item.href || (item.href !== "/admin" && item.href !== "/reseller" && pathname.startsWith(item.href));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-semibold transition-colors ${
                    active ? "bg-brand-gold text-white shadow-pop" : "text-brand-fog hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <span className="text-base leading-none">{item.icon}</span>
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}

export function SignOutButton() {
  const router = useRouter();
  return (
    <button
      onClick={async () => {
        await fetch("/api/auth/logout", { method: "POST" });
        router.push("/");
        router.refresh();
      }}
      className="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-semibold text-brand-fog transition-colors hover:bg-white/10 hover:text-white"
    >
      Sign out
    </button>
  );
}
