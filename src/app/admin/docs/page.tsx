import Link from "next/link";

export const metadata = { title: "Admin guide" };

const shortcuts = [
  { href: "/admin/orders", label: "Orders", detail: "Review payment, fulfillment and customer order status." },
  { href: "/admin/payments", label: "Payments", detail: "Check gateway verification and reconcile payment records." },
  { href: "/admin/delivery-tracker", label: "Delivery", detail: "See scanner state, recent delivery activity and order batches." },
  { href: "/admin/suppliers", label: "Suppliers", detail: "Review supplier health, catalogue state and routing controls." },
  { href: "/admin/wallets", label: "Wallets", detail: "Inspect each supplier's deposit and earnings separately." },
  { href: "/admin/resellers", label: "Resellers", detail: "Approve stores, suspend access and review commission settings." },
  { href: "/admin/messages", label: "Messages", detail: "Continue admin–reseller conversations and support threads." },
  { href: "/admin/audit", label: "Audit", detail: "Inspect recent privileged actions and their change snapshots." },
];

const guidance = [
  {
    title: "Daily operations",
    tone: "border-sky-300/20 bg-sky-300/[0.05]",
    steps: [
      "Check Payments and Orders for unresolved or failed states before taking action.",
      "Use Delivery to compare the active scanner action with the latest delivery event.",
      "Review supplier health and the daily catalogue refresh results before changing routing controls.",
    ],
  },
  {
    title: "Wallets and payouts",
    tone: "border-amber-300/20 bg-amber-300/[0.05]",
    steps: [
      "Supplier deposit funds and supplier earnings are separate balances; inspect them per supplier.",
      "Reseller withdrawal requests are manual-only. A request reserves available earnings until it is paid or rejected.",
      "The Platform Payouts page can record a manual transfer or submit a real DataMart payout only after explicit confirmation. Never retry an unclear transfer until it is reconciled.",
    ],
  },
  {
    title: "Reseller storefronts",
    tone: "border-emerald-300/20 bg-emerald-300/[0.05]",
    steps: [
      "Approval activates the reseller dashboard and public store. Use the reseller record to review its details.",
      "Standard bundle prices are guarded at checkout by the higher of the admin/base price and the cheapest enabled, available supplier cost.",
      "Bulk checkout is for 2–10 standard bundles in one storefront payment; MashUp and main-store checkout remain separate.",
    ],
  },
  {
    title: "Support and records",
    tone: "border-violet-300/20 bg-violet-300/[0.05]",
    steps: [
      "Customer issue reports open a thread for the relevant store owner; admin and reseller conversations remain in Messages.",
      "Use the Audit page to inspect the actor, action, entity and saved change snapshot for privileged operations.",
      "Chat attachments are not available until a private media path is in place; public image URLs are not suitable for private customer conversations.",
    ],
  },
];

export default function AdminDocsPage() {
  return (
    <div className="space-y-5">
      <header className="relative overflow-hidden rounded-2xl border border-brand-gold/20 bg-gradient-to-br from-[#0e2037] via-[#142d4b] to-[#102339] p-5 shadow-card sm:p-7">
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-brand-goldLight">Operations handbook</p>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-white sm:text-3xl">Admin guide</h1>
            <p className="mt-2 text-sm text-slate-300">A quick reference for orders, suppliers, reseller stores, support and payout controls.</p>
          </div>
          <Link href="/admin" className="btn-gold btn-sm">Back to dashboard <span aria-hidden="true">→</span></Link>
        </div>
      </header>

      <section aria-label="Admin shortcuts" className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {shortcuts.map((item) => (
          <Link key={item.href} href={item.href} className="admin-card group min-h-24 p-3.5 transition hover:-translate-y-0.5 hover:border-brand-gold/30 hover:bg-white/[0.045]">
            <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-extrabold text-white">{item.label}</h2><span className="text-brand-goldLight transition group-hover:translate-x-0.5" aria-hidden="true">↗</span></div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{item.detail}</p>
          </Link>
        ))}
      </section>

      <section aria-label="Operating guidance" className="grid gap-3 lg:grid-cols-2">
        {guidance.map((topic) => (
          <article key={topic.title} className={`admin-card border p-4 sm:p-5 ${topic.tone}`}>
            <h2 className="text-base font-extrabold text-white">{topic.title}</h2>
            <ol className="mt-3 space-y-2.5">
              {topic.steps.map((step, index) => (
                <li key={step} className="flex gap-3 text-sm leading-relaxed text-slate-300">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/10 text-[10px] font-black text-brand-goldLight">{index + 1}</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </article>
        ))}
      </section>
    </div>
  );
}
