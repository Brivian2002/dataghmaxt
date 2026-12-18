import Link from "next/link";
import { db } from "@/lib/db";
import { StatCard, HealthPill, PaymentPill, SupplierPill } from "@/components/ui";
import { formatGHS } from "@/lib/money";
import { maskPhone } from "@/lib/phone";
import { AdminDeveloperWallet } from "@/components/admin-developer-wallet";

export default async function AdminOverview() {
  const [customers, orders, confirmedOrders, saleSum, ledgerSum, suppliers, recentOrders, agentSide, directSide, owedWithdrawals, owedPayouts] = await Promise.all([
    db.customer.count(),
    db.internalOrder.count(),
    db.internalOrder.count({ where: { paymentStatus: "payment_verified" } }),
    db.platformLedgerEntry.aggregate({ where: { entryType: "sale" }, _sum: { amountMinor: true } }),
    db.platformLedgerEntry.aggregate({ _sum: { amountMinor: true } }),
    db.supplier.findMany({ orderBy: { createdAt: "asc" } }),
    db.internalOrder.findMany({
      orderBy: { createdAt: "desc" },
      take: 6,
      include: { customer: { select: { normalizedPhone: true } }, actualSupplier: { select: { displayName: true } } },
    }),
    // Profit split by store type: net of sale - cost - fees - commission,
    // restricted to order-backed ledger rows (per store type).
    db.platformLedgerEntry.aggregate({
      where: { orderId: { not: null }, order: { resellerId: { not: null } } },
      _sum: { amountMinor: true },
    }),
    db.platformLedgerEntry.aggregate({
      where: { orderId: { not: null }, order: { resellerId: null } },
      _sum: { amountMinor: true },
    }),
    db.withdrawalRequest.aggregate({ where: { status: { in: ["pending", "approved"] } }, _sum: { amountMinor: true } }),
    db.adminPayout.aggregate({ where: { status: { in: ["pending", "processing", "review"] } }, _sum: { amountMinor: true } }),
  ]);

  const pending = await db.internalOrder.count({ where: { supplierStatus: { in: ["dispatch_pending", "supplier_processing"] } } });
  const unresolved = await db.supplierOrderAttempt.count({ where: { status: { in: ["ambiguous", "duplicate_pending", "submitted"] } } });

  const supplierCards = [];
  for (const s of suppliers) {
    const snapshot = await db.walletSnapshot.findFirst({ where: { supplierId: s.id }, orderBy: { capturedAt: "desc" } });
    const [assigned, orderCount] = await Promise.all([
      db.customerSupplierAssignment.count({ where: { supplierId: s.id } }),
      db.internalOrder.count({ where: { actualSupplierId: s.id } }),
    ]);
    supplierCards.push({ s, snapshot, assigned, orderCount });
  }

  return (
    <div className="space-y-8">
      <section className="dark-panel flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="section-eyebrow text-brand-goldLight">Dataghmaxt control panel</p>
          <h2 className="mt-2 text-xl font-extrabold text-white">Manage stores, resellers, payments, and API-backed fulfilment</h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-brand-fog">Use the internal controls to review reseller accounts, reconcile payments, manage catalogue and routing, and process withdrawals. Credentials remain in Vercel’s server-side environment.</p>
        </div>
        <Link href="/admin/resellers" className="btn-gold shrink-0">View reseller accounts →</Link>
      </section>

      <AdminDeveloperWallet />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Customers" value={String(customers)} hint="All identified recipients" />
        <StatCard label="Confirmed orders" value={String(confirmedOrders)} hint={`${orders} total created`} />
        <StatCard label="Gross sales" value={formatGHS(saleSum._sum.amountMinor ?? 0)} accent />
        <StatCard label="Platform profit" value={formatGHS(ledgerSum._sum.amountMinor ?? 0)} hint="Sales − costs − fees − commissions" />
        <StatCard label="Profit — agent stores" value={formatGHS(agentSide._sum.amountMinor ?? 0)} hint="Net of reseller profit paid out" />
        <StatCard label="Profit — direct sales" value={formatGHS(directSide._sum.amountMinor ?? 0)} hint="Main-store sales, no reseller profit" />
        <StatCard label="Payouts owed" value={formatGHS((owedWithdrawals._sum.amountMinor ?? 0) + (owedPayouts._sum.amountMinor ?? 0))} hint="Pending withdrawals + admin payouts" />
        <StatCard label="Pending dispatch" value={String(pending)} />
        <StatCard label="Unresolved attempts" value={String(unresolved)} hint={unresolved > 0 ? "Run reconciliation" : "All clear"} />
        <StatCard label="Suppliers" value={`${suppliers.filter((s) => s.enabled).length}/${suppliers.length} enabled`} />
        <StatCard label="Routing mode" value="Weighted" hint={suppliers.map((s) => `${s.storeType} ${s.weight}%`).join(" · ")} />
      </div>

      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-brand-navy">Supplier health</h2>
          <Link href="/admin/suppliers" className="text-sm font-bold text-brand-goldHover hover:underline">Manage →</Link>
        </div>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {supplierCards.map(({ s, snapshot, assigned, orderCount }) => (
            <div key={s.id} className="card p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-extrabold text-brand-navy">{s.displayName}</p>
                  <p className="text-xs text-brand-muted">{s.storeType} store · {s.internalCode}</p>
                </div>
                <HealthPill status={s.healthStatus} />
              </div>
              <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                <div className="rounded-xl bg-brand-cloud py-3">
                  <p className="text-[10px] font-bold uppercase text-brand-muted">Deposit</p>
                  <p className="mt-1 text-sm font-extrabold text-brand-navy">{formatGHS(snapshot?.depositMinor ?? 0)}</p>
                </div>
                <div className="rounded-xl bg-brand-cloud py-3">
                  <p className="text-[10px] font-bold uppercase text-brand-muted">Earnings</p>
                  <p className="mt-1 text-sm font-extrabold text-brand-navy">{formatGHS(snapshot?.earningsAvailableMinor ?? 0)}</p>
                </div>
                <div className="rounded-xl bg-brand-cloud py-3">
                  <p className="text-[10px] font-bold uppercase text-brand-muted">Pending</p>
                  <p className="mt-1 text-sm font-extrabold text-brand-navy">{formatGHS(snapshot?.earningsPendingMinor ?? 0)}</p>
                </div>
              </div>
              <div className="mt-3 flex justify-between text-xs text-brand-muted">
                <span>Weight {s.weight}% · {assigned} home customers</span>
                <span>{orderCount} orders routed</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-brand-navy">Recent orders</h2>
          <Link href="/admin/orders" className="text-sm font-bold text-brand-goldHover hover:underline">All orders →</Link>
        </div>
        <div className="card mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead className="border-b border-brand-line bg-brand-cloud">
              <tr>
                <th className="th">Reference</th>
                <th className="th">Bundle</th>
                <th className="th">Recipient</th>
                <th className="th">Amount</th>
                <th className="th">Payment</th>
                <th className="th">Fulfilment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-line/70">
              {recentOrders.map((o) => (
                <tr key={o.id} className="hover:bg-brand-cloud/60">
                  <td className="td font-bold">{o.publicReference}</td>
                  <td className="td">{o.network} {o.capacityGb}GB</td>
                  <td className="td">{maskPhone(o.customer.normalizedPhone)}</td>
                  <td className="td font-semibold">{formatGHS(o.sellingPriceMinor)}</td>
                  <td className="td"><PaymentPill status={o.paymentStatus} /></td>
                  <td className="td">
                    <SupplierPill status={o.supplierStatus} />
                    {o.actualSupplier ? <span className="ml-2 text-xs text-brand-muted">{o.actualSupplier.displayName}</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
