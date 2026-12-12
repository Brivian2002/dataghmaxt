import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { SectionHead } from "@/components/ui";
import { BRAND } from "@/lib/brand";

export const metadata = { title: "About Us" };

const VALUES = [
  { icon: "💰", title: "Best prices guaranteed", text: "Every bundle is quoted from our supplier stores before payment — the price you see is the price you pay, locked by a price-integrity snapshot." },
  { icon: "🛡️", title: "Payments done right", text: "Hosted Visa-capable card checkout. We verify every payment server-side and keep a platform-owned ledger independent of supplier wallets." },
  { icon: "🤝", title: "Reseller-first", text: "Our dual-supplier routing keeps prices low and stock available, so your customers never wait. Earnings are calculated transparently on the platform." },
  { icon: "🌍", title: "Made for Ghana", text: "MTN, Telecel and AirtelTigo bundles with local phone validation and Ghana cedi pricing throughout." },
];

export default function AboutPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="flex-1">
        <section className="gradient-gold">
          <div className="mx-auto max-w-6xl px-4 py-14">
            <h1 className="text-4xl font-extrabold text-brand-navy">About {BRAND.name}</h1>
            <p className="mt-3 max-w-2xl text-base font-medium text-brand-navy/80">{BRAND.tagline}</p>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-12">
          <SectionHead eyebrow="Who we are" title="A licensed data marketplace built for Ghanaians" />
          <div className="mt-6 max-w-3xl space-y-4 text-sm leading-relaxed text-brand-muted">
            <p>
              {BRAND.name} is a Ghana-focused data-bundle marketplace. We run one customer experience powered by
              independent, licensed supplier stores — every purchase is routed to the store that can fulfil it fastest
              at the quoted price, and every cedi is reconciled on a platform-owned ledger.
            </p>
            <p>
              For customers, that means cheap bundles, clear prices, non-expiry data and honest order tracking. For
              resellers, it means a structured dashboard with your own customers, orders and platform-calculated
              earnings — no manual balance guessing.
            </p>
          </div>
        </section>

        <section className="bg-white py-12">
          <div className="mx-auto max-w-6xl px-4">
            <SectionHead eyebrow="Why us" title="What we stand for" center />
            <div className="mt-10 grid gap-5 sm:grid-cols-2">
              {VALUES.map((v) => (
                <div key={v.title} className="card p-6">
                  <span className="text-2xl">{v.icon}</span>
                  <p className="mt-3 font-bold text-brand-navy">{v.title}</p>
                  <p className="mt-2 text-sm leading-relaxed text-brand-muted">{v.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-12">
          <div className="dark-panel flex flex-wrap items-center justify-between gap-4 p-8">
            <div>
              <h2 className="text-2xl font-extrabold text-white">{BRAND.resellerHook}</h2>
              <p className="mt-2 text-sm text-brand-fog">{BRAND.communityLine} — create your account and start earning today.</p>
            </div>
            <Link href="/register" className="btn-gold">Create free account</Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
