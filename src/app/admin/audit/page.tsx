import { db } from "@/lib/db";
import { Badge } from "@/components/ui";
import styles from "./audit.module.css";

export const metadata = { title: "Audit Logs" };

function compactJson(value: string | null) {
  if (!value) return "No new-value snapshot";
  try { return JSON.stringify(JSON.parse(value), null, 2); }
  catch { return value; }
}

export default async function AdminAuditPage() {
  const logs = await db.auditLog.findMany({
    orderBy: { createdAt: "desc" },
    take: 80,
    include: { actor: { select: { email: true } } },
  });
  const latest = logs[0]?.createdAt;

  return (
    <div className="space-y-4">
      <header className="relative overflow-hidden rounded-2xl border border-brand-gold/20 bg-gradient-to-br from-[#0e2037] via-[#142d4b] to-[#102339] p-4 shadow-card sm:p-5">
        <div className="relative flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-brand-goldLight">System records</p>
            <h1 className="mt-1 text-xl font-black text-white sm:text-2xl">Audit activity</h1>
            <p className="mt-1 text-xs text-slate-400">Latest {logs.length} privileged actions</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-black/10 px-3 py-2 text-right">
            <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500">Most recent</p>
            <p className="mt-0.5 text-xs font-semibold text-slate-200">{latest ? new Date(latest).toLocaleString("en-GB") : "No activity yet"}</p>
          </div>
        </div>
      </header>

      <section aria-label="Recent audit activity" className="space-y-2">
        {logs.map((log, index) => (
          <article key={log.id} className={`admin-card min-w-0 p-3 sm:p-4 ${styles.entry}`} style={{ animationDelay: `${Math.min(index, 12) * 30}ms` }}>
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-2">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="info">{log.action}</Badge>
                  <span className="text-[11px] text-slate-400">{log.entityType}{log.entityId ? <span className="font-mono text-slate-500"> · {log.entityId.slice(0, 10)}{log.entityId.length > 10 ? "…" : ""}</span> : null}</span>
                </div>
                <p className="mt-1.5 break-all text-xs font-semibold text-slate-200">{log.actor?.email ?? "system"}</p>
              </div>
              <time className="shrink-0 text-[10px] text-slate-500" dateTime={log.createdAt.toISOString()}>{new Date(log.createdAt).toLocaleString("en-GB")}</time>
            </div>
            <details className="group mt-2 border-t border-white/[0.07] pt-2">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[11px] font-semibold text-brand-goldLight outline-none focus-visible:ring-2 focus-visible:ring-brand-gold">
                <span>View change snapshot</span>
                <span className="text-slate-500 transition group-open:rotate-180" aria-hidden="true">⌄</span>
              </summary>
              <pre className="mt-2 max-h-64 overflow-auto rounded-lg border border-white/[0.07] bg-black/20 p-3 whitespace-pre-wrap break-all text-[10px] leading-relaxed text-slate-300">{compactJson(log.newValue)}</pre>
            </details>
          </article>
        ))}
        {logs.length === 0 ? <div className="admin-card p-8 text-center text-sm text-slate-400">No audit activity has been recorded yet.</div> : null}
      </section>
    </div>
  );
}
