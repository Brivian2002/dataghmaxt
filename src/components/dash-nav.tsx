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

/** White-label brand identity: agents see THEIR store, not the platform. */
export interface DashboardBrand {
  name: string;
  logoUrl?: string | null;
  initials?: string;
  /** Tiny attribution line under the sidebar brand ("Powered by DataGHmart"). */
  attribution?: string;
  /** Where the brand mark links (storefront for agents, / for admin). */
  homeHref?: string;
}

/** SVG stroke paths per nav icon name (24x24 grid). */
const ICON_PATHS: Record<string, string[]> = {
  grid: ["M3 3h7v7H3z", "M14 3h7v7h-7z", "M14 14h7v7h-7z", "M3 14h7v7H3z"],
  activity: ["M3 12h4l3-8 4 16 3-8h4"],
  megaphone: ["M3 11l18-5v12L3 13v-2z", "M11.6 16.8a3 3 0 11-5.8-1.6"],
  box: ["M21 8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z", "M3.3 7l8.7 5 8.7-5", "M12 22V12"],
  layers: ["M12 2L2 7l10 5 10-5-10-5z", "M2 17l10 5 10-5", "M2 12l10 5 10-5"],
  store: ["M3 9l1.5-5h15L21 9", "M3 9h18v11a1 1 0 01-1 1H4a1 1 0 01-1-1V9z", "M9 21v-6h6v6"],
  wallet: ["M21 12V7H5a2 2 0 010-4h14v4", "M3 5v14a2 2 0 002 2h16v-5", "M18 12a2 2 0 000 4h4v-4h-4z"],
  route: ["M6 16a3 3 0 100 6 3 3 0 000-6z", "M9 19h8.5a3.5 3.5 0 000-7h-11a3.5 3.5 0 010-7H15", "M18 2a3 3 0 100 6 3 3 0 000-6z"],
  bag: ["M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4H6z", "M3 6h18", "M16 10a4 4 0 01-8 0"],
  cash: ["M2 6h20v12H2z", "M12 9a3 3 0 100 6 3 3 0 000-6z", "M6 12h.01", "M18 12h.01"],
  file: ["M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z", "M14 2v6h6", "M16 13H8", "M16 17H8", "M10 9H8"],
  users: ["M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2", "M9 11a4 4 0 100-8 4 4 0 000 8z", "M23 21v-2a4 4 0 00-3-3.87", "M16 3.13a4 4 0 010 7.75"],
  coin: ["M12 2a10 10 0 100 20 10 10 0 000-20z", "M16 8h-6a2 2 0 100 4h4a2 2 0 010 4H8", "M12 6v2", "M12 16v2"],
};

function NavIcon({ name }: { name: string }) {
  const paths = ICON_PATHS[name] ?? ICON_PATHS.grid;
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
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
                  className={`flex items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold ${
                    active ? "bg-brand-gold text-brand-navy shadow-pop" : "text-brand-fog hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <span className="text-base leading-none"><NavIcon name={item.icon} /></span>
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

function BrandMark({ brand }: { brand?: DashboardBrand }) {
  const name = brand?.name ?? "DataGHmart";
  const initials = brand?.initials ?? (brand ? name.slice(0, 2).toUpperCase() : "DG");
  const mark = brand?.logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element -- white-label logo can be any https host
    <img src={brand.logoUrl} alt={`${name} logo`} className="h-9 w-9 rounded-xl bg-white object-cover" />
  ) : (
    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-gold text-sm font-black text-brand-navy shadow-pop">{initials}</span>
  );
  return (
    <div className="flex items-center gap-2.5">
      {mark}
      <span className="text-base font-extrabold tracking-tight text-white">{name}</span>
    </div>
  );
}

/**
 * Datamart-style dark chrome around dashboard content: brand sidebar with
 * grouped nav on desktop, scrollable nav bar on mobile, page heading row with
 * the signed-in account and sign-out action. `brand` re-skins the chrome for
 * white-label agent dashboards (their name/logo/URL).
 */
export function DashboardChrome({
  user,
  groups,
  title,
  subtitle,
  brand,
  children,
}: {
  user: { email: string; role: string };
  groups: NavGroup[];
  title: string;
  subtitle?: string;
  brand?: DashboardBrand;
  children: React.ReactNode;
}) {
  const homeHref = brand?.homeHref ?? "/";
  const pathname = usePathname();
  const showResellerBackLink = Boolean(brand && pathname.startsWith("/reseller/") && pathname !== "/reseller");
  return (
    <div className="admin-content min-h-screen lg:flex">
      {/* sidebar - desktop */}
      <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-white/5 bg-brand-navy/80 px-4 py-6 lg:sticky lg:top-0 lg:flex lg:h-screen">
        <div>
          <Link href={homeHref} aria-label={`Back to ${brand?.name ?? "storefront"}`} className="px-2">
            <BrandMark brand={brand} />
          </Link>
          {brand?.attribution ? <p className="mt-1 px-2 text-[10px] font-semibold text-brand-fog/60">{brand.attribution}</p> : null}
          <p className="mt-1 px-2 text-[10px] font-bold uppercase tracking-[0.18em] text-brand-fog/60">{title}</p>
          <div className="mt-6">
            <DashNav groups={groups} />
          </div>
        </div>
        <div className="border-t border-white/5 px-2 pt-4">
          <p className="truncate text-xs font-semibold text-slate-300">{user.email}</p>
          <p className="text-[10px] font-bold uppercase tracking-wider text-brand-fog/70">{user.role.replace(/_/g, " ")}</p>
          <div className="mt-2.5">
            <SignOutButton />
          </div>
        </div>
      </aside>

      {/* main column */}
      <div className="min-w-0 flex-1 bg-[#0f1a2e]">
        {/* mobile top bar */}
        <header className="border-b border-white/5 bg-brand-navy/80 px-4 py-3 lg:hidden">
          <div className="flex items-center justify-between gap-3">
            <Link href={homeHref} aria-label={`Back to ${brand?.name ?? "storefront"}`}>
              <BrandMark brand={brand} />
            </Link>
            <SignOutButton />
          </div>
          <div className="mt-3">
            <DashNav groups={groups} />
          </div>
        </header>

        <main className="mx-auto min-h-screen w-full max-w-7xl bg-[#0f1a2e] px-4 py-6 sm:px-6 lg:py-8">
          {showResellerBackLink ? (
            <Link href="/reseller" className="mb-4 inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm font-semibold text-brand-fog transition-colors hover:border-brand-gold/50 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold">
              <span aria-hidden="true">←</span> Back to reseller dashboard
            </Link>
          ) : null}
          <div className="mb-6">
            <h1 className="admin-head">{title}</h1>
            {subtitle ? <p className="admin-sub mt-1">{subtitle}</p> : null}
          </div>
          {children}
        </main>
      </div>
    </div>
  );
}
