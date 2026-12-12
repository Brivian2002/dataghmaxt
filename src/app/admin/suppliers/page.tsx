export const dynamic = "force-dynamic";

import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { HealthPill } from "@/components/ui";
import { SupplierActions } from "@/components/admin-actions";
import { formatGHS } from "@/lib/money";

export const metadata = { title: "Supplier Management" };

export default async function AdminSuppliersPage() {
  const suppliers = await db.supplier.findMany({ orderBy: { createdAt: "asc" } });
  const cards = [];
  for (const s of suppliers) {
    const snapshot = await db.walletSnapshot.findFirst({ where: { supplierId: s.id }, orderBy: { capturedAt: "desc" } });
    const [assigned, orderCount, failed24] = await Promise.all([
      db.customerSupplierAssignment.count({ where: { supplierId: s.id } }),
      db.internalOrder.count({ where: { actualSupplierId: s.id } }),
      db.supplierOrderAttempt.count({
        where: { supplierId: s.id, status: { in: ["failed", "ambiguous"] }, submittedAt: { gte: new Date(Date.now() - 86400000) } },
      }),
    ]);
    cards.push({ s, snapshot, assigned, orderCount, failed24 });
  }

  return (
    <div className="space-y-6">
      <div className="card p-4 text-sm text-brand-muted">
        Adapter mode: <span className="chip bg-brand-gold/15 text-brand-goldHover">{env.supplierMode === "live" ? "Live DataMart Store API" : "Simulator (sandbox)"}</span>{" "}
        · API keys stay server-side and are referenced by environment-variable name only ({suppliers.map((s) => s.apiKeyRef).join(", ")}).
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        {cards.map(({ s, snapshot, assigned, orderCount, failed24 }) => (
          <div key={s.id} className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-extrabold text-brand-navy">{s.displayName}</p>
                <p className="text-xs text-brand-muted">
                  {s.storeType} store · {s.internalCode} · key ref {s.apiKeyRef}
                </p>
              </div>
              <HealthPill status={s.healthStatus} />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-center sm:grid-cols-4">
              {[
                { l: "Deposit", v: formatGHS(snapshot?.depositMinor ?? 0) },
                { l: "Earnings avail.", v: formatGHS(snapshot?.earningsAvailableMinor ?? 0) },
                { l: "Earnings pending", v: formatGHS(snapshot?.earningsPendingMinor ?? 0) },
                { l: "Home customers", v: String(assigned) },
              ].map((k) => (
                <div key={k.l} className="rounded-xl bg-brand-cloud py-3">
                  <p className="text-[10px] font-bold uppercase text-brand-muted">{k.l}</p>
                  <p className="mt-1 text-sm font-extrabold text-brand-navy">{k.v}</p>
                </div>
              ))}
            </div>

            <div className="mt-3 flex justify-between text-xs text-brand-muted">
              <span>{orderCount} orders routed · weight {s.weight}% · priority {s.priority}</span>
              <span className={failed24 > 0 ? "font-bold text-red-600" : ""}>{failed24} failed/ambiguous (24 h)</span>
            </div>

            <SupplierActions id={s.id} enabled={s.enabled} weight={s.weight} />
            <p className="mt-3 text-[11px] text-brand-muted">
              Disabling prevents new order selection; orders already accepted by this store keep being tracked.
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
