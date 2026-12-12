import Link from "next/link";
import { Logo } from "@/components/ui";
import { BRAND } from "@/lib/brand";
import { getSessionUser } from "@/lib/auth";

const NAV_LINKS = [
  { href: "/", label: "Home" },
  { href: "/buy", label: "Buy Data" },
  { href: "/track", label: "Track Order" },
  { href: "/about", label: "About Us" },
  { href: "/contact", label: "Contact" },
];

/** Structured storefront header - white bar, navy links, golden CTA. */
export async function SiteHeader() {
  const user = await getSessionUser();
  return (
    <header className="sticky top-0 z-40 border-b border-brand-line/70 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
        <Link href="/" aria-label="DataGHmart home">
          <Logo />
        </Link>
        <nav className="hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-lg px-3 py-2 text-sm font-semibold text-brand-navy transition-colors hover:bg-brand-gold/10 hover:text-brand-goldHover">
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {user ? (
            user.role === "reseller" ? (
              <Link href="/reseller" className="btn-outline btn-sm">Reseller dashboard</Link>
            ) : user.role === "super_admin" || user.role === "admin" ? (
              <Link href="/admin" className="btn-outline btn-sm">Admin</Link>
            ) : (
              <Link href="/buy" className="btn-outline btn-sm">My account</Link>
            )
          ) : (
            <Link href="/login" className="hidden text-sm font-semibold text-brand-navy hover:text-brand-goldHover sm:inline-flex">Sign in</Link>
          )}
          <Link href="/buy" className="btn-gold btn-sm">Buy Data Now →</Link>
        </div>
      </div>
    </header>
  );
}

/** Navy footer with structured link columns. */
export function SiteFooter() {
  return (
    <footer className="mt-16 bg-brand-navy text-white">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 md:grid-cols-4">
        <div>
          <Logo onDark />
          <p className="mt-4 text-sm leading-relaxed text-brand-fog">{BRAND.tagline}</p>
          <p className="mt-4 chip bg-brand-gold/20 text-brand-goldLight">🔔 {BRAND.communityLine}</p>
        </div>
        <div>
          <p className="text-sm font-bold uppercase tracking-wider text-brand-goldLight">Quick links</p>
          <ul className="mt-4 space-y-2 text-sm text-brand-fog">
            {NAV_LINKS.slice(1, 4).map((l) => (
              <li key={l.href}><Link href={l.href} className="hover:text-white">{l.label}</Link></li>
            ))}
            <li><Link href="/register" className="hover:text-white">Create account</Link></li>
          </ul>
        </div>
        <div>
          <p className="text-sm font-bold uppercase tracking-wider text-brand-goldLight">Networks</p>
          <ul className="mt-4 space-y-2 text-sm text-brand-fog">
            <li><Link href="/buy?network=MTN" className="hover:text-white">MTN bundles</Link></li>
            <li><Link href="/buy?network=TELECEL" className="hover:text-white">Telecel bundles</Link></li>
            <li><Link href="/buy?network=AIRTELTIGO" className="hover:text-white">AirtelTigo bundles</Link></li>
          </ul>
        </div>
        <div>
          <p className="text-sm font-bold uppercase tracking-wider text-brand-goldLight">Contact</p>
          <ul className="mt-4 space-y-2 text-sm text-brand-fog">
            <li>{BRAND.supportEmail}</li>
            <li>{BRAND.supportPhone}</li>
            <li>{BRAND.location}</li>
            <li className="pt-1 text-xs">{BRAND.deliveryPromise}</li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 py-5 text-center text-xs text-brand-fog">
        © {new Date().getFullYear()} DataGHmart Ghana · Secured by hosted Visa card checkout · MTN, Telecel and AirtelTigo are trademarks of their respective owners.
      </div>
    </footer>
  );
}
