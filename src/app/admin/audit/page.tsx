export const dynamic = "force-dynamic";

import { db } from "@/lib/db";
import { Badge } from "@/components/ui";

export const metadata = { title: "Audit Logs" };

export default async function AdminAuditPage() {
  const logs = await db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 80, include: { actor: { select: { email: true } } } });

  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[780px]">
        <thead className="border-b border-brand-line bg-brand-cloud">
          <tr>
            <th className="th">When</th>
            <th className="th">Actor</th>
            <th className="th">Action</th>
            <th className="th">Entity</th>
            <th className="th">Change</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-brand-line/70">
          {logs.map((l) => (
            <tr key={l.id} className="hover:bg-brand-cloud/60 align-top">
              <td className="td whitespace-nowrap text-xs">{new Date(l.createdAt).toLocaleString("en-GB")}</td>
              <td className="td text-xs font-semibold">{l.actor?.email ?? "system"}</td>
              <td className="td"><Badge tone="info">{l.action}</Badge></td>
              <td className="td text-xs">{l.entityType}{l.entityId ? <span className="text-brand-muted"> · {l.entityId.slice(0, 10)}…</span> : null}</td>
              <td className="td max-w-md">
                <pre className="whitespace-pre-wrap break-all text-[11px] leading-snug text-brand-muted">
                  {l.newValue ?? ""}
                </pre>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
