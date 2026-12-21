import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { SectionHead } from "@/components/ui";
import { BRAND, waNumber } from "@/lib/brand";

export const metadata = {
  title: "Customer Support and Contact",
  description: "Get help with a DataGHmart data bundle order in Ghana. Contact support by phone or WhatsApp and include your order reference for faster assistance.",
  alternates: { canonical: "/contact" },
};

function Icon({ d, className = "h-5 w-5" }: { d: string; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const CHANNELS = [
  {
    icon: "M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8 10a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 2Z",
    title: "Phone support",
    value: BRAND.supportPhone,
    href: `tel:${BRAND.supportPhone}`,
    hint: "For order and delivery questions",
    tone: "bg-brand-gold/15 text-brand-goldHover",
  },
  {
    icon: "M21 11.5a8.4 8.4 0 0 1-9 8.4 8.6 8.6 0 0 1-3.7-.9L3 21l2-5.3a8.4 8.4 0 1 1 16-4.2Z",
    title: "WhatsApp chat",
    value: BRAND.whatsapp,
    href: `${BRAND.whatsappChatUrl}&text=${encodeURIComponent("Hello DataGHmart, I need help with a data bundle.")}`,
    hint: "Fastest response - send your order reference",
    tone: "bg-emerald-500/15 text-emerald-600",
  },
  {
    icon: "M3 11.5 21 3l-3.5 18-5.5-6-3 3v-4.5L14.5 8 6 12.5 3 11.5Z",
    title: "WhatsApp channel",
    value: "Join our channel",
    href: BRAND.whatsappChannelUrl,
    hint: "Price drops and reseller deals every week",
    tone: "bg-brand-navy/10 text-brand-navy",
  },
  {
    icon: "M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11ZM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
    title: "Location",
    value: BRAND.location,
    hint: "DataGHmart support in Greater Accra",
    tone: "bg-brand-info/15 text-blue-600",
  },
];

const CHECKLIST = [
  "Check the Track Order page first using your order reference, transaction ID or phone number.",
  "Delivery may take less than 30 minutes, or longer when there are system or network issues.",
  "Payment is final after confirmation. If payment succeeded but delivery failed, an approved refund is normally completed within 24-72 hours.",
  "Refunds do not usually apply to an incorrect recipient number, a change of mind or delays caused by the mobile network.",
  "Promotional prices may change or be withdrawn without notice. The current price shown at checkout is the applicable price.",
];

export default function ContactPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1">
        {/* Hero */}
        <section className="relative isolate overflow-hidden bg-brand-navy">
          <div aria-hidden="true" className="absolute -left-20 -top-24 h-80 w-80 rounded-full bg-brand-gold/15 blur-3xl" />
          <div className="relative mx-auto max-w-6xl px-4 py-16 sm:py-20">
            <p className="chip border border-brand-gold/40 bg-brand-gold/10 text-brand-goldLight">We are here to help</p>
            <h1 className="mt-4 max-w-2xl text-4xl font-extrabold leading-tight text-white sm:text-5xl">
              Contact <span className="text-brand-gold">{BRAND.name}</span>
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-brand-fog">
              For the fastest help, include your order reference or transaction ID, the recipient number and a short description of the issue.
            </p>
          </div>
        </section>

        {/* Channels */}
        <section className="mx-auto max-w-6xl px-4 py-14">
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {CHANNELS.map((c) => (
              <a
                key={c.title}
                href={c.href ?? "#"}
                target={c.href && !c.href.startsWith("/") && !c.href.startsWith("tel:") ? "_blank" : undefined}
                rel="noopener noreferrer"
                className="card group p-6 transition-all hover:-translate-y-1 hover:border-brand-gold/60"
              >
                <span className={`flex h-12 w-12 items-center justify-center rounded-xl ${c.tone}`}>
                  <Icon d={c.icon} />
                </span>
                <p className="mt-4 text-xs font-bold uppercase tracking-wider text-brand-muted">{c.title}</p>
                <p className="mt-1 font-extrabold text-brand-navy group-hover:text-brand-goldHover">{c.value}</p>
                <p className="mt-2 text-xs leading-relaxed text-brand-muted">{c.hint}</p>
              </a>
            ))}
          </div>

          {/* Quick actions */}
          <div className="mt-10 grid gap-5 lg:grid-cols-[1.2fr_1fr]">
            <div className="card p-6 sm:p-8">
              <p className="section-eyebrow">Before you contact us</p>
              <h2 className="mt-1 text-xl font-extrabold text-brand-navy sm:text-2xl">A few quick checks save time</h2>
              <ul className="mt-5 space-y-3">
                {CHECKLIST.map((item, i) => (
                  <li key={i} className="flex gap-3 text-sm leading-relaxed text-brand-muted">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-success/15 text-brand-success">
                      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m4.5 12.5 5 5 10-11" /></svg>
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="card flex flex-col justify-between overflow-hidden p-0">
              <div className="gradient-gold px-6 py-6">
                <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-brand-navy/70">Fastest route</p>
                <p className="mt-1 text-xl font-extrabold text-brand-navy">WhatsApp us directly</p>
                <p className="mt-2 text-sm leading-relaxed text-brand-navy/80">
                  Our team replies within minutes during business hours. Tap below to start a chat with your order reference ready.
                </p>
              </div>
              <div className="flex flex-col gap-3 p-6">
                <a
                  href={`${BRAND.whatsappChatUrl}&text=${encodeURIComponent("Hello DataGHmart, I need help with a data bundle.")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-gold w-full"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.04 2a9.9 9.9 0 0 0-8.4 15.2L2 22l4.9-1.6A9.9 9.9 0 1 0 12.04 2Zm5.8 14.2c-.3.8-1.5 1.5-2.1 1.5-.6.1-1.3.1-2-.1a17 17 0 0 1-3.6-1.6 13.6 13.6 0 0 1-4-4.3c-.4-.7-.9-1.6-.9-2.5s.5-1.7.9-2c.3-.3.6-.4.9-.4h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.5.5c-.2.2-.3.4-.1.7a10.6 10.6 0 0 0 4.7 4.1c.3.1.5.1.7-.1l1.2-1.4c.2-.3.4-.3.7-.2l2.1 1c.3.2.5.3.6.4.1.3.1.9-.2 1.6Z" /></svg>
                  Chat on WhatsApp
                </a>
                <Link href="/track" className="btn-outline w-full">Track my order</Link>
                <p className="text-center text-xs text-brand-muted">Support number: {BRAND.supportPhone} · WhatsApp: {BRAND.whatsapp}</p>
              </div>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
