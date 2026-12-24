import Link from "next/link";
import type { Metadata } from "next";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { SectionHead } from "@/components/ui";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Start a Data Reseller Store in Ghana",
  description:
    "Start a Ghana data bundle reseller store with your own link. Sell MTN, Telecel and AirtelTigo bundles with automatic order tracking and platform-calculated earnings.",
  alternates: { canonical: "/resellers" },
  openGraph: {
    title: "Start a Data Reseller Store in Ghana | DataGHmart",
    description: "Get a branded storefront for selling MTN, Telecel and AirtelTigo data bundles across Ghana.",
    url: "/resellers",
    images: [{ url: "/logo.png", width: 512, height: 512, alt: "DataGHmart logo" }],
  },
};

const BENEFITS = [
  {
    icon: "M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm4 4h8M4 12h16M4 16h10",
    title: "Your own storefront",
    text: "A self-contained page at dataghmart.vercel.app/your-name with your store name, tagline and WhatsApp support - nothing to host, nothing to build.",
  },
  {
    icon: "M4 19V5m0 14h16M8 15v-4m4 4V8m4 7v-2",
    title: "Live prices, zero stock",
    text: "The same live MTN, Telecel and AirtelTigo price flyer as the main store, refreshed on every load. You never buy stock upfront or touch a supplier.",
  },
  {
    icon: "M13 2 4.5 13.5H11L10 22l8.5-11.5H13L13 2Z",
    title: "Automatic attribution",
    text: "Every customer who checks out on your page is permanently credited to you. No coupon codes to share, no spreadsheets to maintain.",
  },
  {
    icon: "M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
    title: "Platform-calculated earnings",
    text: "Your dashboard shows sales, customers and commission in exact cedis. Request a payout whenever your balance is ready - we handle the suppliers and delivery.",
  },
  {
    icon: "M17 20h5v-2a3 3 0 0 0-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 0 1 5.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 0 1 9.288 0M15 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
    title: "Customer tools built in",
    text: "Customers track orders themselves with the reference they get after payment, so your phone stays quiet while orders still move.",
  },
  {
    icon: "M12.04 2a9.9 9.9 0 0 0-8.4 15.2L2 22l4.9-1.6A9.9 9.9 0 1 0 12.04 2Z",
    title: "WhatsApp community",
    text: "Weekly reseller deals and price drops on our WhatsApp channel, and direct support on chat whenever you or a customer needs help.",
  },
];

const STEPS = [
  {
    n: "1",
    title: "Create your free reseller account",
    text: "Register on this site and choose \"I want to resell\". Pick a store username and an optional store name - no fees, no paperwork.",
  },
  {
    n: "2",
    title: "Get your store link instantly",
    text: "Once your store is approved, your dashboard shows your public link (dataghmart.vercel.app/your-name) with copy-and-share buttons for WhatsApp.",
  },
  {
    n: "3",
    title: "Share it with your customers",
    text: "Customers buy exactly like on the main site - guest checkout, no account needed - and every order is credited to you automatically.",
  },
  {
    n: "4",
    title: "Watch orders and earnings grow",
    text: "Your dashboard lists every order with status and commission. The platform handles suppliers, delivery and payment reconciliation end to end.",
  },
];

export default function ResellersPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />

      <main className="flex-1">
        {/* Hero */}
        <section className="relative isolate overflow-hidden bg-brand-navy">
          <div aria-hidden="true" className="absolute -right-16 -top-24 h-80 w-80 rounded-full bg-brand-gold/20 blur-3xl" />
          <div aria-hidden="true" className="absolute -left-24 bottom-0 h-72 w-72 rounded-full bg-brand-gold/10 blur-3xl" />
          <div className="relative mx-auto max-w-6xl px-4 py-16 md:py-20">
            <p className="chip border border-white/20 bg-white/10 text-white">Reseller program</p>
            <h1 className="mt-4 max-w-3xl text-4xl font-extrabold leading-tight text-white sm:text-5xl">
              Sell data under your own store name - we do the heavy lifting
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-white/80">
              Your own page on this site, live wholesale prices, automatic order attribution and earnings in exact cedis.
              Everything runs inside DataGHmart, so you only focus on your customers.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/register?type=reseller" className="btn-gold px-7 py-3.5 text-base">
                Become a reseller
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
              </Link>
              <Link href="/login" className="btn-on-dark px-6 py-3.5 text-base">Reseller sign in</Link>
            </div>
            <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold text-white/80">
              <span>Free to join</span>
              <span>No stock to buy</span>
              <span>Earnings visible in your dashboard</span>
            </div>
          </div>
        </section>

        {/* Benefits */}
        <section className="mx-auto max-w-6xl px-4 py-14">
          <SectionHead
            eyebrow="What you get"
            title="A complete resale business in one link"
            sub="The storefront, catalogue, checkout, delivery and tracking are all handled by the platform - your store page is fully self-contained."
            center
          />
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {BENEFITS.map((b) => (
              <div key={b.title} className="card p-6">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-gold/15 text-brand-goldHover">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={b.icon} /></svg>
                </span>
                <p className="mt-4 font-bold text-brand-navy">{b.title}</p>
                <p className="mt-2 text-sm leading-relaxed text-brand-muted">{b.text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Steps */}
        <section className="bg-white py-14">
          <div className="mx-auto max-w-6xl px-4">
            <SectionHead eyebrow="How it works" title="From signup to your first sale" center />
            <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((s) => (
                <div key={s.n} className="card p-6">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-brand-yellow to-brand-gold text-base font-extrabold text-white shadow-pop">{s.n}</span>
                  <p className="mt-4 font-bold text-brand-navy">{s.title}</p>
                  <p className="mt-2 text-sm leading-relaxed text-brand-muted">{s.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Support & community */}
        <section className="mx-auto max-w-6xl px-4 py-14">
          <div className="grid gap-5 md:grid-cols-2">
            <div className="card flex flex-col justify-between gap-6 p-7">
              <div>
                <p className="section-eyebrow">Reseller support</p>
                <h2 className="mt-2 text-2xl font-extrabold text-brand-navy">Talk to the team on WhatsApp</h2>
                <p className="mt-3 text-sm leading-relaxed text-brand-muted">
                  Questions about pricing, payouts or a customer order? Message us any time - we reply within minutes
                  during business hours, and the WhatsApp channel posts reseller deals every week.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <a
                  href={`${BRAND.whatsappChatUrl}&text=${encodeURIComponent("Hello DataGHmart, I want to become a reseller.")}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-gold"
                >
                  Chat on WhatsApp
                </a>
                <a href={BRAND.whatsappChannelUrl} target="_blank" rel="noopener noreferrer" className="btn-outline">
                  Join the channel
                </a>
              </div>
            </div>
            <div className="dark-panel p-7">
              <p className="section-eyebrow text-brand-goldLight">Already a reseller?</p>
              <h2 className="mt-2 text-2xl font-extrabold text-white">Your dashboard and store are waiting</h2>
              <p className="mt-3 text-sm leading-relaxed text-brand-fog">
                Sign in to see today&apos;s orders, your customers and your available balance. Your store link works even
                while you are offline - orders keep flowing and are credited to your account automatically.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href="/login" className="btn-gold">Reseller sign in</Link>
                <Link href="/track" className="btn-on-dark">Track an order</Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
