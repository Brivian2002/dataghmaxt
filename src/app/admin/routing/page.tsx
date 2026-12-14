import { db } from "@/lib/db";
import { getRoutingConfig } from "@/lib/routing";
import { RoutingForm } from "@/components/admin-actions";
import { formatGHS } from "@/lib/money";

export const metadata = { title: "Routing & Allocation" };

export default async function AdminRoutingPage() {
  const config = await getRoutingConfig();
  const logs = await db.routingDecision.findMany({
    orderBy: { createdAt: "desc" },
    take: 25,
    include: { chosenSupplier: { select: { displayName: true } } },
  });

  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-4 text-lg font-extrabold text-white">Configuration (v{config.version})</h2>
        <RoutingForm
          config={{
            mode: config.mode,
            simpleWeight: config.simpleWeight,
            fullWeight: config.fullWeight,
            minMarginMinor: config.minMarginMinor,
            maxFailureRate: config.maxFailureRate,
            fallbackEnabled: config.fallbackEnabled,
            version: config.version,
          }}
        />
      </section>

      <section>
        <h2 className="mb-4 text-lg font-extrabold text-white">Routing decision log</h2>
        <div className="admin-card overflow-x-auto">
          <table className="w-full min-w-[720px]">
            <thead className="border-b border-white/10 bg-white/5">
              <tr>
                <th className="th">When</th>
                <th className="th">Phase</th>
                <th className="th">Decision</th>
                <th className="th">Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {logs.map((d) => (
                <tr key={d.id} className="hover:bg-white/5">
                  <td className="td whitespace-nowrap text-xs">{new Date(d.createdAt).toLocaleString("en-GB")}</td>
                  <td className="td"><span className="chip bg-brand-info/15 text-blue-700">{d.phase}</span></td>
                  <td className="td font-semibold">{d.chosenSupplier?.displayName ?? "—"}</td>
                  <td className="td text-xs text-slate-400">{d.reason}</td>
                </tr>
              ))}
              {logs.length === 0 ? (
                <tr><td className="td text-slate-400" colSpan={4}>No routing decisions recorded yet.</td></tr>
              ) : null}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-slate-400">
          Minimum margin rule: {formatGHS(config.minMarginMinor)} per order · max failure rate {config.maxFailureRate}% ·
          {" "}fallback {config.fallbackEnabled ? "enabled" : "disabled"}.
        </p>
      </section>
    </div>
  );
}
