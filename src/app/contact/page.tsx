import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/storefront";
import { SectionHead } from "@/components/ui";
import { BRAND } from "@/lib/brand";

export const metadata = { title: "Contact Us" };

const CHANNELS = [
  { icon: "📞", title: "Phone support", value: BRAND.supportPhone, href: `tel:${BRAND.supportPhone}`, hint: "For order and delivery questions" },
  { icon: "💬", title: "WhatsApp", value: BRAND.whatsapp, href: `https://wa.me/233${BRAND.whatsapp.slice(1)}`, hint: "Send your reference with your message" },
  { icon: "📍", title: "Location", value: BRAND.location, hint: "DataGHmart support in Greater Accra" },
];

export default function ContactPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-12">
        <SectionHead eyebrow="We're here to help" title="Contact DataGHmart" sub="For the fastest help, include your order reference or transaction ID, the recipient number and a short description of the issue." />
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {CHANNELS.map((c) => (
            <div key={c.title} className="card p-6">
              <span className="text-2xl">{c.icon}</span>
              <p className="mt-3 font-bold text-brand-navy">{c.title}</p>
              {c.href ? <Link href={c.href} className="mt-1 block text-sm font-semibold text-brand-goldHover">{c.value}</Link> : <p className="mt-1 text-sm font-semibold text-brand-goldHover">{c.value}</p>}
              <p className="mt-1 text-xs text-brand-muted">{c.hint}</p>
            </div>
          ))}
        </div>

        <div className="card mt-8 p-6">
          <p className="font-bold text-brand-navy">Before you contact us</p>
          <ul className="mt-3 space-y-2 text-sm leading-relaxed text-brand-muted">
            <li>• Check the Track Order page using your order reference, transaction ID or phone number.</li>
            <li>• Delivery may take less than 30 minutes, or longer when there are system or network issues.</li>
            <li>• Payment is final after confirmation. If payment succeeded but delivery failed, an approved refund is normally completed within 24–72 hours.</li>
            <li>• Refunds do not usually apply to an incorrect recipient number, a change of mind or delays caused by the mobile network.</li>
            <li>• Promotional prices may change or be withdrawn without notice. The current price shown at checkout is the applicable price.</li>
          </ul>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
