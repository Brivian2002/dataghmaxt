import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { SectionHead } from "@/components/ui";
import { BRAND } from "@/lib/brand";

export const metadata = {
  title: "About Ghana Data Bundles",
  description: "Learn how DataGHmart helps customers across Ghana compare and buy MTN, Telecel and AirtelTigo data bundles with tracked delivery and local support.",
  alternates: { canonical: "/about" },
};

function Icon({ d, className = "h-5 w-5" }: { d: string; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const VALUES = [
  {
    icon: "M13 2 4.5 13.5H11L10 22l8.5-11.5H13L13 2Z",
    title: "Payment-confirmed processing",
    text: "Orders are processed after payment confirmation. Delivery time depends on the network and supplier; use your order reference to check progress.",
  },
  {
    icon: "M2 8h20M2 12h20M6 6h.01M6 10h.01M6 14h.01M8 18h8M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z",
    title: "Convenient payment",
    text: "Pay with mobile money or card through our secure hosted checkout. Guest checkout is available, so an account is never required to buy.",
  },
  {
    icon: "M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11ZM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
    title: "Made for Ghana",
    text: "Choose MTN, Telecel or AirtelTigo bundles and pay in Ghana cedis, with support based in Adenta, Greater Accra and prices refreshed from local supplier stores.",
  },
  {
    icon: "M3 3v18h18M8 16v-5M12 16V8M16 16v-8M20 16v-3",
    title: "Trackable orders",
    text: "Every order gets a live-tracking reference. Check delivery progress on the Track Order page at any time, or reach our team by phone or WhatsApp for help.",
  },
];

const STATS = [
  { big: "3", small: "Networks to browse" },
  { big: "Live", small: "Bundle availability and prices" },
  { big: "Guest", small: "Checkout available" },
  { big: "Track", small: "Your order using its reference" },
];

const TIMELINE = [
  { step: "Pick a bundle", text: "Live prices from our supplier stores, exact cedi amounts - no guesswork." },
  { step: "Pay securely", text: "Mobile money or card on a hosted checkout that never stores your card details." },
  { step: "Track delivery", text: "Check order progress using your reference; delivery depends on the network and supplier." },
];

export default function AboutPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1">
        {/* Hero */}
        <section className="relative isolate overflow-hidden bg-brand-navy">
          <div aria-hidden="true" className="absolute -right-20 -top-24 h-80 w-80 rounded-full bg-brand-gold/15 blur-3xl" />
          <div className="relative mx-auto max-w-6xl px-4 py-16 sm:py-20">
            <p className="chip border border-brand-gold/40 bg-brand-gold/10 text-brand-goldLight">About {BRAND.name}</p>
            <h1 className="mt-4 max-w-2xl text-4xl font-extrabold leading-tight text-white sm:text-5xl">
              Simple, affordable data for <span className="text-brand-gold">everyday Ghana</span>
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-brand-fog">
              {BRAND.name} helps customers buy MTN, Telecel and AirtelTigo data bundles quickly and affordably - with live prices, secure hosted checkout and honest, trackable delivery.
            </p>
            <div className="mt-8 grid max-w-3xl gap-4 sm:grid-cols-4">
              {STATS.map((s) => (
                <div key={s.small} className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3.5 backdrop-blur-sm">
                  <p className="text-xl font-extrabold text-brand-goldLight">{s.big}</p>
                  <p className="mt-1 text-[11px] font-semibold leading-snug text-brand-fog">{s.small}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Who we are */}
        <section className="mx-auto max-w-6xl px-4 py-14">
          <div className="grid items-start gap-10 lg:grid-cols-2">
            <div>
              <SectionHead eyebrow="Who we are" title="A data marketplace you can trust" />
              <div className="mt-6 space-y-4 text-sm leading-relaxed text-brand-muted sm:text-base">
                <p>
                  {BRAND.name} is a Ghanaian data marketplace for MTN, Telecel and AirtelTigo bundles. The storefront shows current bundle availability and live promotional prices when our supplier stores offer them - every price on the site is an exact cedi amount, refreshed each time the page loads.
                </p>
                <p>
                  Choose a bundle, enter the recipient number and continue through our secure hosted checkout. You can check out as a guest, and every order comes with a reference you can use on the Track Order page at any time.
                </p>
              </div>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link href="/buy" className="btn-gold">Buy a bundle</Link>
                <Link href="/track" className="btn-outline">Track an order</Link>
              </div>
            </div>
            <div className="card overflow-hidden p-0">
              <div className="gradient-gold px-6 py-5">
                <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-brand-navy/70">How an order works</p>
                <p className="mt-1 text-lg font-extrabold text-brand-navy">From checkout to delivery</p>
              </div>
              <ol className="divide-y divide-brand-line/70">
                {TIMELINE.map((t, i) => (
                  <li key={t.step} className="flex items-start gap-4 px-6 py-4">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-navy text-xs font-extrabold text-brand-gold">{i + 1}</span>
                    <div>
                      <p className="text-sm font-extrabold text-brand-navy">{t.step}</p>
                      <p className="mt-1 text-sm leading-relaxed text-brand-muted">{t.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        {/* Values */}
        <section className="bg-white py-14">
          <div className="mx-auto max-w-6xl px-4">
            <SectionHead eyebrow="What to expect" title="Clear service, from checkout to delivery" center />
            <div className="mt-10 grid gap-5 sm:grid-cols-2">
              {VALUES.map((v) => (
                <div key={v.title} className="card flex gap-4 p-6 transition-colors hover:border-brand-gold/50">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-yellow to-brand-gold text-brand-navy shadow-pop">
                    <Icon d={v.icon} />
                  </span>
                  <div>
                    <p className="font-bold text-brand-navy">{v.title}</p>
                    <p className="mt-2 text-sm leading-relaxed text-brand-muted">{v.text}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Help CTA */}
        <section className="mx-auto max-w-6xl px-4 py-14">
          <div className="dark-panel flex flex-wrap items-center justify-between gap-4 p-8">
            <div>
              <h2 className="text-2xl font-extrabold text-white">Need help with an order?</h2>
              <p className="mt-2 text-sm text-brand-fog">
                Call {BRAND.supportPhone} or WhatsApp {BRAND.whatsapp}. Approved refunds for a successful payment that did not deliver normally take 24-72 hours.
              </p>
            </div>
            <div className="flex gap-3">
              <Link href="/contact" className="btn-gold">Contact us</Link>
              <a href={BRAND.whatsappChannelUrl} target="_blank" rel="noopener noreferrer" className="btn-on-dark">Join our channel</a>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
