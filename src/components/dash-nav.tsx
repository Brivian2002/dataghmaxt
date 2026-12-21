"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export interface NavItem { href: string; label: string; icon: string; }
export interface NavGroup { group: string; items: NavItem[]; }

/** White-label brand identity: agents see THEIR store, not the platform. */
export interface DashboardBrand {
  name: string;
  logoUrl?: string | null;
  initials?: string;
  attribution?: string;
  homeHref?: string;
}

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
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths.map((d) => <path key={d} d={d} />)}</svg>;
}

export function DashNav({ groups, collapsed = false, onNavigate }: { groups: NavGroup[]; collapsed?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const [unread, setUnread] = useState({ private: 0, customer: 0 });
  useEffect(() => {
    let active = true;
    let loading = false;
    const load = async () => {
      if (!active || loading || document.visibilityState !== "visible") return;
      loading = true;
      try { const response = await fetch("/api/notifications", { cache: "no-store" }); const data = await response.json().catch(() => ({})); if (active && response.ok) setUnread({ private: Number(data.unreadPrivate ?? 0), customer: Number(data.unreadCustomer ?? 0) }); }
      finally { loading = false; }
    };
    void load();
    const timer = window.setInterval(() => void load(), 5000);
    document.addEventListener("visibilitychange", load);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", load); };
  }, []);
  return <nav id="dashboard-navigation" className="dashboard-sidebar-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-4" aria-label="Dashboard navigation">
    {groups.map((g) => <div key={g.group} className="mb-5">
      <p className={`mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400 ${collapsed ? "sr-only" : ""}`}>{g.group}</p>
      <div className="space-y-1">{g.items.map((item) => {
        const active = pathname === item.href || (item.href !== "/admin" && item.href !== "/reseller" && pathname.startsWith(item.href));
        const isMessages = item.href.endsWith("/messages");
        const isSupport = item.href.endsWith("/support");
        const badge = isMessages ? unread.private : isSupport ? unread.customer : 0;
        return <Link key={item.href} href={item.href} onClick={() => { if (isMessages || isSupport) void fetch("/api/notifications", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ inbox: isMessages ? "private" : "customer" }) }).then(() => setUnread((current) => ({ ...current, [isMessages ? "private" : "customer"]: 0 }))); onNavigate?.(); }} title={collapsed ? item.label : undefined} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold ${collapsed ? "justify-center" : ""} ${active ? "bg-brand-gold text-brand-navy shadow-pop" : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"}`}><span className="shrink-0 leading-none"><NavIcon name={item.icon} /></span><span className={collapsed ? "sr-only" : "truncate"}>{item.label}</span>{badge > 0 ? <span className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 py-0.5 text-[10px] font-black text-white">{badge > 99 ? "99+" : badge}</span> : null}</Link>;
      })}</div>
    </div>)}
  </nav>;
}

export function SignOutButton({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  return <button onClick={async () => { await fetch("/api/auth/logout", { method: "POST" }); router.push("/"); router.refresh(); }} title={compact ? "Sign out" : undefined} aria-label="Sign out" className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition-colors hover:border-brand-gold hover:bg-brand-gold/10 hover:text-slate-950">{compact ? "↪" : "Sign out"}</button>;
}

function BrandMark({ brand, collapsed = false }: { brand?: DashboardBrand; collapsed?: boolean }) {
  const name = brand?.name ?? "DataGHmart";
  const initials = brand?.initials ?? (brand ? name.slice(0, 2).toUpperCase() : "DG");
  const mark = brand?.logoUrl ? <img src={brand.logoUrl} alt={`${name} logo`} className="h-9 w-9 rounded-xl bg-white object-cover" /> : <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-gold text-sm font-black text-brand-navy shadow-pop">{initials}</span>;
  return <div className={`flex items-center gap-2.5 ${collapsed ? "justify-center" : ""}`}>{mark}<span className={collapsed ? "sr-only" : "text-base font-extrabold tracking-tight text-slate-900"}>{name}</span></div>;
}

export function DashboardChrome({ user, groups, title, subtitle, brand, children }: { user: { email: string; role: string }; groups: NavGroup[]; title: string; subtitle?: string; brand?: DashboardBrand; children: React.ReactNode }) {
  const homeHref = brand?.homeHref ?? "/";
  const pathname = usePathname();
  const showResellerBackLink = Boolean(brand && pathname.startsWith("/reseller/") && pathname !== "/reseller");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const stored = window.localStorage.getItem("dashboard-sidebar-collapsed");
    if (stored === "true") setCollapsed(true);
  }, []);
  function toggleCollapsed() {
    setCollapsed((value) => { const next = !value; window.localStorage.setItem("dashboard-sidebar-collapsed", String(next)); return next; });
  }

  return <div className="admin-content min-h-screen">
    {mobileOpen ? <button aria-label="Close dashboard navigation" onClick={() => setMobileOpen(false)} className="fixed inset-0 z-40 bg-black/60 lg:hidden" /> : null}
    <aside className={`dashboard-sidebar fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-slate-200 bg-white shadow-xl shadow-slate-950/10 transition-[transform,width] duration-200 lg:translate-x-0 ${mobileOpen ? "translate-x-0" : "-translate-x-full"} ${collapsed ? "lg:w-20" : "lg:w-72"}`}>
      <div className={`relative flex h-20 shrink-0 items-center border-b border-slate-200 px-4 ${collapsed ? "justify-center" : "justify-between"}`}>
        <Link href={homeHref} aria-label={`Back to ${brand?.name ?? "storefront"}`}><BrandMark brand={brand} collapsed={collapsed} /></Link>
        <button onClick={toggleCollapsed} aria-label={collapsed ? "Expand dashboard sidebar" : "Collapse dashboard sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} className={`hidden rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 lg:inline-flex ${collapsed ? "absolute right-1 top-1" : ""}`}>{collapsed ? "→" : "←"}</button>
        <button onClick={() => setMobileOpen(false)} aria-label="Close dashboard navigation" className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 lg:hidden">×</button>
      </div>
      {brand?.attribution && !collapsed ? <p className="shrink-0 px-5 pt-3 text-[10px] font-semibold text-slate-400">{brand.attribution}</p> : null}
      <DashNav groups={groups} collapsed={collapsed} onNavigate={() => setMobileOpen(false)} />
      <div className={`shrink-0 border-t border-slate-200 p-3 lg:hidden ${collapsed ? "flex justify-center" : ""}`}><div className={collapsed ? "sr-only" : "mb-2 truncate text-[10px] text-slate-400"}>{user.email}</div><SignOutButton compact={collapsed} /></div>
    </aside>

    <div className={`min-w-0 flex-1 bg-[#0f1a2e] transition-[margin] duration-200 ${collapsed ? "lg:ml-20" : "lg:ml-72"}`}>
      <header className="sticky top-0 z-30 flex min-h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur sm:px-6">
        <button onClick={() => setMobileOpen(true)} aria-expanded={mobileOpen} aria-controls="dashboard-navigation" aria-label="Open dashboard navigation" className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 lg:hidden">☰</button>
        <div className="min-w-0 flex-1 lg:flex-none"><p className="truncate text-xs font-extrabold uppercase tracking-[0.12em] text-slate-500">{user.role === "reseller" ? "Agent workspace" : "Admin workspace"}</p><p className="hidden truncate text-[10px] text-slate-400 sm:block">{user.email}</p></div>
        <div className="hidden lg:block"><SignOutButton /></div>
      </header>
      <main className="mx-auto min-h-screen w-full max-w-[1600px] min-w-0 bg-[#0f1a2e] px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
        {showResellerBackLink ? <Link href="/reseller" className="mb-4 inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm font-semibold text-brand-fog transition-colors hover:border-brand-gold/50 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold">← Back to reseller dashboard</Link> : null}
        <div className="mb-6"><h1 className="admin-head">{title}</h1>{subtitle ? <p className="admin-sub mt-1">{subtitle}</p> : null}</div>
        {children}
      </main>
    </div>
  </div>;
}
