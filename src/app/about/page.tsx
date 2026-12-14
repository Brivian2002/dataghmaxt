import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { SectionHead } from "@/components/ui";
import { BRAND } from "@/lib/brand";

export const metadata = { title: "About Us" };

const VALUES = [
  { icon: "⚡", title: "Fast delivery", text: "Data bundles are sent after payment confirmation. Delivery may take less than 30 minutes, but system or network issues can sometimes cause delays." },
  { icon: "💳", title: "Convenient payment", text: "Pay with mobile money or card through the existing hosted DataGHmart checkout. Guest checkout is available, so an account is not required." },
  { icon: "📍", title: "Made for Ghana", text: "Choose MTN, Telecel or AirtelTigo bundles and pay in Ghana cedis, with support based in Adenta, Greater Accra." },
  { icon: "🔎", title: "Trackable orders", text: "Keep your order reference or transaction ID and use Track Order to check delivery progress. Our support team can also help by phone or WhatsApp." },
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
          <SectionHead eyebrow="Who we are" title="Simple, affordable data for Ghana" />
          <div className="mt-6 max-w-3xl space-y-4 text-sm leading-relaxed text-brand-muted">
            <p>{BRAND.name} helps customers buy MTN, Telecel and AirtelTigo data bundles quickly and affordably. The storefront shows current bundle availability and live promotional prices when they are offered.</p>
            <p>Choose a bundle, enter the recipient number and continue through the existing DataGHmart payment checkout. You can check out as a guest, and you should keep the resulting reference or transaction ID for tracking and support.</p>
          </div>
        </section>

        <section className="bg-white py-12">
          <div className="mx-auto max-w-6xl px-4">
            <SectionHead eyebrow="What to expect" title="Clear service, from checkout to delivery" center />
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
              <h2 className="text-2xl font-extrabold text-white">Need help with an order?</h2>
              <p className="mt-2 text-sm text-brand-fog">Call {BRAND.supportPhone} or WhatsApp {BRAND.whatsapp}. Approved refunds for a successful payment that did not deliver normally take 24–72 hours.</p>
            </div>
            <Link href="/contact" className="btn-gold">Contact us</Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
