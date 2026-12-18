"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "@/components/ui";
import { ThemeToggle } from "@/components/theme-toggle";

const NAV_LINKS = [
  { href: "/", label: "Home" },
  { href: "/buy", label: "Buy Data" },
  { href: "/track", label: "Track Order" },
  { href: "/marketplace", label: "Marketplace" },
  { href: "/blog", label: "Blog" },
  { href: "/resellers", label: "Resellers" },
  { href: "/about", label: "About Us" },
  { href: "/contact", label: "Contact" },
];

/** White sticky storefront header with a professional mobile drawer. */
export function SiteHeaderClient() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => setOpen(false), [pathname]);

  return (
    <header
      className={`sticky top-0 z-40 border-b transition-all ${
        scrolled ? "border-brand-line/70 bg-white shadow-card" : "border-transparent bg-white/95 backdrop-blur"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
        <Link href="/" aria-label="DataGHmart home" onClick={() => setOpen(false)}>
          <Logo />
        </Link>

        <nav className="hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((l) => {
            const active = pathname === l.href;
            return (
              <Link
                key={l.href}
                href={l.href}
                className={`rounded-lg px-3 py-2 text-sm font-semibold transition-colors hover:bg-brand-gold/10 hover:text-brand-goldHover ${
                  active ? "bg-brand-gold/15 text-brand-goldHover" : "text-brand-navy"
                }`}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link
            href="/login"
            className="hidden rounded-lg px-3 py-2 text-sm font-semibold text-brand-navy transition-colors hover:bg-brand-gold/10 sm:inline-flex"
          >
            Sign in
          </Link>
          <Link href="/buy" className="btn-gold btn-sm">Buy Data Now</Link>
          <button
            type="button"
            aria-label="Toggle menu"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-brand-line text-brand-navy transition-colors hover:border-brand-gold md:hidden"
          >
            {open ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
            )}
          </button>
        </div>
      </div>

      {open ? (
        <div className="border-t border-brand-line/60 bg-white px-4 pb-4 pt-2 md:hidden">
          <nav className="flex flex-col">
            {NAV_LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className={`rounded-lg px-3 py-3 text-sm font-semibold ${pathname === l.href ? "bg-brand-gold/15 text-brand-goldHover" : "text-brand-navy"} hover:bg-brand-gold/10`}
              >
                {l.label}
              </Link>
            ))}
            <Link href="/login" className="rounded-lg px-3 py-3 text-sm font-semibold text-brand-navy hover:bg-brand-gold/10">Sign in</Link>
            <Link href="/register?type=reseller" className="mt-1 rounded-lg px-3 py-3 text-sm font-semibold text-brand-navy hover:bg-brand-gold/10">Become a reseller</Link>
          </nav>
        </div>
      ) : null}
    </header>
  );
}
