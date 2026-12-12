import { SiteFooter, SiteHeader } from "@/components/storefront";
import { SectionHead } from "@/components/ui";
import { BRAND } from "@/lib/brand";

export const metadata = { title: "Contact Us" };

const CHANNELS = [
  { icon: "✉️", title: "Email support", value: BRAND.supportEmail, hint: "Replies within one business day" },
  { icon: "📞", title: "Phone / WhatsApp", value: BRAND.supportPhone, hint: "Mon–Sat, 8:00–18:00 GMT" },
  { icon: "📍", title: "Location", value: BRAND.location, hint: "Remote-first support nationwide" },
];

export default function ContactPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-12">
        <SectionHead eyebrow="We're here to help" title="Contact DataGHmart" sub="Order issues, reseller questions or partnership enquiries — reach us on any channel below. Include your DGH-XXXXXX order reference so we can help fastest." />
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {CHANNELS.map((c) => (
            <div key={c.title} className="card p-6">
              <span className="text-2xl">{c.icon}</span>
              <p className="mt-3 font-bold text-brand-navy">{c.title}</p>
              <p className="mt-1 text-sm font-semibold text-brand-goldHover">{c.value}</p>
              <p className="mt-1 text-xs text-brand-muted">{c.hint}</p>
            </div>
          ))}
        </div>

        <div className="card mt-8 p-6">
          <p className="font-bold text-brand-navy">Before you write in</p>
          <ul className="mt-3 space-y-2 text-sm text-brand-muted">
            <li>• Check your order status first on the Track Order page — delivery usually lands in 10 minutes to 24 hours.</li>
            <li>• If payment left your card but the order shows unpaid, our server-side reconciliation will match it automatically; give it a few minutes.</li>
            <li>• Refunds are processed through the same gateway you paid with, once the supplier outcome is confirmed.</li>
          </ul>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
