import Link from "next/link";
import { Logo } from "@/components/ui";
import { SiteHeaderClient } from "@/components/site-header";
import { BRAND } from "@/lib/brand";

export { NAV_LINKS };

const NAV_LINKS = [
  { href: "/", label: "Home" },
  { href: "/buy", label: "Buy Data" },
  { href: "/track", label: "Track Order" },
  { href: "/resellers", label: "Resellers" },
  { href: "/about", label: "About Us" },
  { href: "/contact", label: "Contact" },
];

/** Structured storefront header - white bar, navy links, golden CTA. */
export function SiteHeader() {
  return <SiteHeaderClient />;
}

/** Consistent, always-visible navigation for a reseller's separate store areas. */
export function ResellerStoreNav({ username, active }: { username: string; active: "store" | "products" | "marketplace" | "blog" }) {
  const links = [
    { key: "store", href: `/${username}`, label: "Store" },
    { key: "products", href: `/${username}/products`, label: "Bundles" },
    { key: "marketplace", href: `/${username}/marketplace`, label: "Marketplace" },
    { key: "blog", href: `/${username}/blog`, label: "Journal" },
  ] as const;
  return <nav aria-label="Store sections" className="flex w-full items-center gap-1 overflow-x-auto rounded-2xl border border-brand-line bg-brand-cloud p-1 sm:w-auto">
    {links.map((link) => <Link key={link.key} href={link.href} aria-current={active === link.key ? "page" : undefined} className={`shrink-0 rounded-xl px-4 py-2 text-sm font-bold transition ${active === link.key ? "bg-white text-brand-navy shadow-sm" : "text-brand-muted hover:bg-white/70 hover:text-brand-navy"}`}>{link.label}</Link>)}
  </nav>;
}

function WhatsAppIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12.04 2a9.9 9.9 0 0 0-8.4 15.2L2 22l4.9-1.6A9.9 9.9 0 1 0 12.04 2Zm5.8 14.2c-.3.8-1.5 1.5-2.1 1.5-.6.1-1.3.1-2-.1a17 17 0 0 1-3.6-1.6 13.6 13.6 0 0 1-4-4.3c-.4-.7-.9-1.6-.9-2.5s.5-1.7.9-2c.3-.3.6-.4.9-.4h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.5.5c-.2.2-.3.4-.1.7a10.6 10.6 0 0 0 4.7 4.1c.3.1.5.1.7-.1l1.2-1.4c.2-.3.4-.3.7-.2l2.1 1c.3.2.5.3.6.4.1.3.1.9-.2 1.6Z" />
    </svg>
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
          <div className="mt-5 flex gap-2">
            <a
              href={`${BRAND.whatsappChatUrl}&text=${encodeURIComponent("Hello DataGHmart!")}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Chat on WhatsApp"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-[#25D366]"
            >
              <WhatsAppIcon />
            </a>
            <a
              href={BRAND.whatsappChannelUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Join our WhatsApp channel"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-brand-gold hover:text-brand-navy"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 11.5 21 3l-3.5 18-5.5-6-3 3v-4.5L14.5 8 6 12.5 3 11.5Z" /></svg>
            </a>
            <a
              href={`tel:${BRAND.supportPhone}`}
              aria-label="Call support"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/25"
            >
              <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 2Z" /></svg>
            </a>
          </div>
        </div>
        <div>
          <p className="text-sm font-bold uppercase tracking-wider text-brand-goldLight">Quick links</p>
          <ul className="mt-4 space-y-2 text-sm text-brand-fog">
            {NAV_LINKS.slice(1, 5).map((l) => (
              <li key={l.href}><Link href={l.href} className="hover:text-white">{l.label}</Link></li>
            ))}
            <li><Link href="/login" className="hover:text-white">Sign in</Link></li>
            <li><Link href="/register" className="hover:text-white">Create account</Link></li>
            <li><Link href="/buy" className="hover:text-white">Buy bundles</Link></li>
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
            <li>Phone: {BRAND.supportPhone}</li>
            <li><a href={`${BRAND.whatsappChatUrl}&text=${encodeURIComponent("Hello DataGHmart, I need help with an order.")}`} target="_blank" rel="noopener noreferrer" className="hover:text-white">Chat on WhatsApp</a></li>
            <li>{BRAND.location}</li>
            <li className="pt-1 text-xs">{BRAND.deliveryPromise}</li>
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10 py-5 text-center text-xs text-brand-fog">
        © {new Date().getFullYear()} DataGHmart Ghana · Mobile money and card payments on secure hosted checkout · MTN, Telecel and AirtelTigo are trademarks of their respective owners.
      </div>
    </footer>
  );
}

/** White-label footer for public reseller stores; never substitutes platform contacts. */
export function ResellerSiteFooter({
  storeName,
  username,
  logoUrl,
  tagline,
  whatsapp,
  supportPhone,
}: {
  storeName: string;
  username: string;
  logoUrl: string | null;
  tagline: string | null;
  whatsapp: string | null;
  supportPhone: string | null;
}) {
  const whatsappDigits = (whatsapp ?? "").replace(/\D/g, "");
  const phone = (supportPhone ?? "").trim();
  const initials = storeName.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]?.toUpperCase() ?? "").join("") || "S";

  return (
    <footer className="mt-16 bg-brand-navy text-white">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-3">
        <div>
          <Link href={`/${username}`} className="flex items-center gap-3" aria-label={`${storeName} home`}>
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- reseller-controlled logo URL
              <img src={logoUrl} alt={`${storeName} logo`} className="h-10 w-10 rounded-xl bg-white object-cover" />
            ) : (
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-gold font-black text-brand-navy">{initials}</span>
            )}
            <span className="font-extrabold">{storeName}</span>
          </Link>
          {tagline ? <p className="mt-3 max-w-sm text-sm leading-relaxed text-brand-fog">{tagline}</p> : null}
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-brand-goldLight">Store links</p>
          <ul className="mt-3 space-y-2 text-sm text-brand-fog">
            <li><Link href={`/${username}/products`} className="hover:text-white">Shop bundles</Link></li>
            <li><Link href={`/${username}/marketplace`} className="hover:text-white">Marketplace</Link></li>
            <li><Link href={`/${username}/blog`} className="hover:text-white">Journal</Link></li>
            <li><Link href={`/${username}#about`} className="hover:text-white">About {storeName}</Link></li>
            <li><Link href={`/${username}#faq`} className="hover:text-white">FAQ</Link></li>
            <li><Link href={`/${username}#contact`} className="hover:text-white">Contact</Link></li>
            <li><Link href="/track" className="hover:text-white">Track an order</Link></li>
          </ul>
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-brand-goldLight">Contact {storeName}</p>
          <div className="mt-3 flex flex-wrap gap-3 text-sm text-brand-fog">
            {whatsappDigits ? <a href={`https://wa.me/${whatsappDigits}`} target="_blank" rel="noopener noreferrer" className="hover:text-white">WhatsApp</a> : null}
            {phone ? <a href={`tel:${phone}`} className="hover:text-white">{phone}</a> : null}
            {!whatsappDigits && !phone ? <span>Contact details have not been added yet.</span> : null}
          </div>
        </div>
      </div>
      <div className="border-t border-white/10 px-4 py-4 text-center text-xs text-brand-fog">
        © {new Date().getFullYear()} {storeName} · Independent reseller store powered by DataGHmart.
      </div>
    </footer>
  );
}
