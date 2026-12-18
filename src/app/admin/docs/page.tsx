import Link from "next/link";

export const metadata = { title: "Admin guide" };
const topics = [
  { title: "Balances", rows: [["Agent earnings", "Available to withdraw is live DataMart agent earnings. Pending earnings have not cleared yet."], ["Purchase credit", "Supplier deposit/virtual credit buys data. It is not agent earnings."], ["Reseller earnings", "Sales commission is recorded to each reseller ledger after verified, completed sales."]] },
  { title: "Withdrawals", rows: [["Minimum", "GHS 10 per request."], ["Request window", "Daily, 12:00 AM–4:00 AM Ghana time (Africa/Accra)."], ["Manual payout", "Each request immediately reserves the amount from available earnings. Send the MoMo payment manually, then mark the request paid to record the withdrawn amount; rejecting the request releases the reservation. Reseller Auto-pay and the DataMart withdrawal signing secret are not used."]] },
  { title: "Storefront publishing", rows: [["Marketplace", "Products are managed separately from data bundles and appear on each store’s Marketplace page."], ["Journal", "Blog posts appear on the store’s Journal page."], ["Navigation", "Store, Marketplace, and Journal are linked in the top navigation and footer."]] },
];
export default function AdminDocsPage() {
  return <div className="space-y-3">
    <div className="dark-panel flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="text-[10px] font-bold uppercase tracking-wider text-brand-goldLight">Reference</p><h2 className="mt-1 text-lg font-extrabold text-white">Admin guide</h2></div><Link href="/admin" className="btn-outline-dark btn-sm">Dashboard</Link></div>
    <div className="grid gap-3 lg:grid-cols-3">{topics.map((topic) => <section key={topic.title} className="admin-card p-4"><h3 className="text-sm font-extrabold text-white">{topic.title}</h3><div className="mt-3 divide-y divide-white/10">{topic.rows.map(([label, detail]) => <div key={label} className="py-2.5 first:pt-0 last:pb-0"><p className="text-xs font-bold text-brand-goldLight">{label}</p><p className="mt-1 text-xs leading-relaxed text-slate-400">{detail}</p></div>)}</div></section>)}</div>
    <div className="flex flex-wrap gap-2"><Link href="/admin/catalogue" className="btn-outline-dark btn-sm">Catalogue</Link><Link href="/admin/withdrawals" className="btn-outline-dark btn-sm">Withdrawals</Link><Link href="/admin/payments" className="btn-outline-dark btn-sm">Transactions</Link><Link href="/admin/platform-payouts" className="btn-outline-dark btn-sm">Payouts</Link></div>
  </div>;
}
