"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function CustomerSupportButton() {
  const pathname = usePathname();
  const firstSegment = pathname.split("/").filter(Boolean)[0] ?? "";
  const reserved = new Set(["about", "admin", "api", "blog", "buy", "contact", "login", "marketplace", "orders", "register", "reseller", "resellers", "support", "track"]);
  const store = firstSegment && !reserved.has(firstSegment) ? firstSegment : "";
  const href = store ? `/support?store=${encodeURIComponent(store)}` : "/support";

  return <Link href={href} aria-label="Open customer support chat" className="fixed bottom-4 left-4 z-[59] flex h-14 w-14 items-center justify-center rounded-full bg-brand-navy text-white shadow-card transition-transform hover:scale-105 active:scale-95 sm:bottom-6 sm:left-6">
    <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 0 1-8 7.5 8.6 8.6 0 0 1-3.4-.7L4 20l1.3-3.5A7.4 7.4 0 0 1 4.5 12 7.5 7.5 0 0 1 12 4.5h.5A7.5 7.5 0 0 1 20 11.5Z" /><path d="M8 11.5h.01M12 11.5h.01M16 11.5h.01" /></svg>
  </Link>;
}
