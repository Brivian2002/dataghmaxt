"use client";

import { useState } from "react";

export function TrackerControl() {
  const [enabled, setEnabled] = useState(true);
  return <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4"><div><p className="text-sm font-bold text-white">Storefront live tracker</p><p className="mt-1 text-xs text-slate-400">Controls the public tracker presentation for this operations session. Supplier keys remain server-side.</p></div><button type="button" onClick={() => setEnabled((v) => !v)} className={`inline-flex items-center gap-2 rounded-full border px-3 py-2 text-xs font-bold ${enabled ? "border-emerald-300/30 bg-emerald-400/10 text-emerald-200" : "border-slate-500/30 bg-slate-500/10 text-slate-300"}`}><span className={`h-2 w-2 rounded-full ${enabled ? "bg-emerald-300" : "bg-slate-500"}`} />{enabled ? "ON · visible" : "OFF · paused"}</button></div>;
}
