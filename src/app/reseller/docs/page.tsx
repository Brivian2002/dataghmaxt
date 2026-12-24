import Link from "next/link";

export const metadata = { title: "Reseller guide" };

const steps = [
  {
    number: "01",
    title: "Set up your storefront",
    detail: "Open Storefront settings to manage your store name, logo and customer contact details. Your public store opens after admin approval; you can prepare its profile while approval is pending.",
    links: [{ href: "/reseller/store", label: "Store settings" }, { href: "/reseller/marketplace", label: "Marketplace posts" }],
  },
  {
    number: "02",
    title: "Choose your selling prices",
    detail: "Use My Prices to set or reset bundle prices. Standard bundles cannot be priced below the higher of the admin/base price and the cheapest enabled, available supplier cost. MashUp keeps its live package-price floor.",
    links: [{ href: "/reseller/pricing", label: "My Prices" }],
  },
  {
    number: "03",
    title: "Share and follow orders",
    detail: "Share your storefront link and reseller code with customers. Orders show payment and delivery states separately; each order keeps its own tracking reference and customer support conversation.",
    links: [{ href: "/reseller/orders", label: "Orders" }, { href: "/reseller/messages", label: "Messages" }],
  },
  {
    number: "04",
    title: "Offer a bulk checkout",
    detail: "From your public storefront catalogue, open Bulk purchase to quote 2–10 standard bundles for separate recipients and pay once. Each bundle receives its own delivery record and tracker. MashUp and the main DataMat checkout are not part of this basket.",
    links: [{ href: "/reseller", label: "Open dashboard" }],
  },
  {
    number: "05",
    title: "Track earnings and request a withdrawal",
    detail: "Earnings and available balance come from your reseller ledger. Submit withdrawals from Withdraw; the request reserves funds until it is paid or rejected. Reseller payouts are manual-only—no automatic transfer is enabled.",
    links: [{ href: "/reseller/earnings", label: "Earnings" }, { href: "/reseller/withdraw", label: "Withdraw" }],
  },
  {
    number: "06",
    title: "Reply to customers",
    detail: "Customer issue reports for your storefront appear in Support. Use Messages for follow-up with customers or the admin team; the notification count points to conversations needing attention.",
    links: [{ href: "/reseller/support", label: "Support" }, { href: "/reseller/messages", label: "Messages" }],
  },
];

export default function ResellerDocsPage() {
  return (
    <div className="min-w-0 space-y-5">
      <header className="relative overflow-hidden rounded-2xl border border-brand-gold/20 bg-gradient-to-br from-[#0e2037] via-[#17334f] to-[#102339] p-5 shadow-card sm:p-7">
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-brand-goldLight">Your store · quick guide</p>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-white sm:text-3xl">Reseller guide</h1>
            <p className="mt-2 text-sm text-slate-300">Set up your shop, price bundles, manage orders and keep earnings clear.</p>
          </div>
          <Link href="/reseller" className="btn-gold btn-sm">Overview <span aria-hidden="true">→</span></Link>
        </div>
      </header>

      <div className="grid gap-3 lg:grid-cols-2">
        {steps.map((step) => (
          <article key={step.number} className="admin-card p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <span className="rounded-xl border border-brand-gold/25 bg-brand-gold/10 px-2.5 py-1.5 font-mono text-xs font-black text-brand-goldLight">{step.number}</span>
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-extrabold text-white">{step.title}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-300">{step.detail}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {step.links.map((link) => <Link key={link.href} href={link.href} className="btn-outline-dark btn-sm">{link.label} <span aria-hidden="true">↗</span></Link>)}
                </div>
              </div>
            </div>
          </article>
        ))}
      </div>

      <div className="rounded-xl border border-amber-300/20 bg-amber-300/[0.06] px-4 py-3 text-xs leading-relaxed text-amber-100">
        Keep your customer-facing prices and order details accurate. If a payment or delivery state is still pending, use its tracker and message support before promising a completion time.
      </div>
    </div>
  );
}
