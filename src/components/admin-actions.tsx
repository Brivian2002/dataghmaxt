"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatGHC } from "@/lib/money";

function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  async function run(url: string, init?: RequestInit, onDone?: (data: Record<string, unknown>) => void) {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(url, init);
      const data = await res.json();
      if (!res.ok) setNote(data.error ?? "Action failed");
      else {
        const fulfilment = data.fulfilment as { outcome?: string } | undefined;
        setNote(
          typeof data.detail === "string"
            ? data.detail
            : typeof data.note === "string"
              ? data.note
              : fulfilment?.outcome
                ? `Fulfilment: ${fulfilment.outcome}`
                : "Done"
        );
        onDone?.(data);
        router.refresh();
      }
      return data;
    } finally {
      setBusy(false);
    }
  }
  return { busy, note, run, setNote };
}

/** Enable/disable + weight + sync + test connection for one supplier card. */
export function SupplierActions({
  id,
  enabled,
  weight,
}: {
  id: string;
  enabled: boolean;
  weight: number;
}) {
  const router = useRouter();
  const [on, setOn] = useState(enabled);
  const [w, setW] = useState(weight);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function patch(data: Record<string, unknown>, label: string) {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(`/api/admin/suppliers/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const body = await res.json();
      setNote(res.ok ? `${label} saved` : body.error ?? "Failed");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function action(path: string, label: string) {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(`/api/admin/suppliers/${id}${path}`, { method: "POST" });
      const body = await res.json();
      if (!res.ok) setNote(body.error ?? "Failed");
      else if (label === "Test connection") {
        const wallet = body.wallet as { depositMinor?: number } | null;
        setNote(`Store ${body.healthStatus}${wallet ? ` · deposit ${formatGHC(wallet.depositMinor ?? 0)}` : ""}`);
        router.refresh();
      } else setNote(`Catalogue synced: ${body.synced} products`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 border-t border-brand-line pt-4">
      <div className="flex flex-wrap items-center gap-3">
        <button
          onClick={() => {
            setOn(!on);
            patch({ enabled: !on }, "Supplier state");
          }}
          disabled={busy}
          className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors ${on ? "bg-brand-success" : "bg-brand-line"}`}
          aria-label="Toggle supplier enabled"
        >
          <span className={`inline-flex h-5 w-5 transform rounded-full bg-white shadow transition-transform ${on ? "translate-x-6" : "translate-x-1"}`} />
        </button>
        <span className={`chip ${on ? "bg-brand-success/15 text-emerald-700" : "bg-brand-navy/10 text-brand-muted"}`}>{on ? "Enabled for new dispatch" : "Disabled"}</span>
        <div className="flex items-center gap-2">
          <label className="text-xs font-semibold text-brand-muted">Weight</label>
          <input
            type="number"
            min={0}
            max={100}
            value={w}
            onChange={(e) => setW(Number(e.target.value))}
            className="w-16 rounded-lg border border-brand-line px-2 py-1.5 text-sm"
          />
          <button onClick={() => patch({ weight: w }, "Weight")} disabled={busy} className="btn-outline btn-sm">Save</button>
        </div>
        <button onClick={() => action("/test", "Test connection")} disabled={busy} className="btn-outline btn-sm">Test connection</button>
        <button onClick={() => action("/sync", "Sync")} disabled={busy} className="btn-outline btn-sm">Sync catalogue</button>
      </div>
      {note ? <p className="mt-2 text-xs font-semibold text-brand-goldHover">{note}</p> : null}
    </div>
  );
}

/** Routing configuration editor (Super Admin only). */
export function RoutingForm({
  config,
}: {
  config: { mode: string; simpleWeight: number; fullWeight: number; minMarginMinor: number; maxFailureRate: number; fallbackEnabled: boolean; version: number };
}) {
  const router = useRouter();
  const [form, setForm] = useState(config);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/admin/routing", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: form.mode,
          simpleWeight: form.simpleWeight,
          fullWeight: form.fullWeight,
          minMarginMinor: form.minMarginMinor,
          maxFailureRate: form.maxFailureRate,
          fallbackEnabled: form.fallbackEnabled,
        }),
      });
      const data = await res.json();
      setNote(res.ok ? `Saved as config v${data.version}` : data.error ?? "Failed");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card p-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="label">Allocation mode</p>
          <select className="input" value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })}>
            <option value="weighted">Weighted (balanced deficit)</option>
            <option value="simple_first">SIMPLE store first</option>
            <option value="full_first">FULL store first</option>
          </select>
        </div>
        <div>
          <p className="label">Fallback on definite rejection</p>
          <select
            className="input"
            value={form.fallbackEnabled ? "on" : "off"}
            onChange={(e) => setForm({ ...form, fallbackEnabled: e.target.value === "on" })}
          >
            <option value="on">Enabled — alternative store after confirmed rejection</option>
            <option value="off">Disabled — refund/manual review instead</option>
          </select>
        </div>
        <div>
          <p className="label">SIMPLE store weight (%)</p>
          <input type="number" min={0} max={100} className="input" value={form.simpleWeight} onChange={(e) => setForm({ ...form, simpleWeight: Number(e.target.value) })} disabled={form.mode !== "weighted"} />
        </div>
        <div>
          <p className="label">FULL store weight (%)</p>
          <input type="number" min={0} max={100} className="input" value={form.fullWeight} onChange={(e) => setForm({ ...form, fullWeight: Number(e.target.value) })} disabled={form.mode !== "weighted"} />
        </div>
        <div>
          <p className="label">Minimum margin per order (pesewas)</p>
          <input type="number" min={0} className="input" value={form.minMarginMinor} onChange={(e) => setForm({ ...form, minMarginMinor: Number(e.target.value) })} />
        </div>
        <div>
          <p className="label">Max recent failure rate (%)</p>
          <input type="number" min={0} max={100} className="input" value={form.maxFailureRate} onChange={(e) => setForm({ ...form, maxFailureRate: Number(e.target.value) })} />
        </div>
      </div>
      <div className="mt-5 flex items-center gap-3">
        <button onClick={save} disabled={busy} className="btn-gold">{busy ? "Saving…" : "Save routing config"}</button>
        {note ? <p className="text-xs font-semibold text-brand-goldHover">{note}</p> : null}
      </div>
      <p className="mt-3 text-xs text-brand-muted">
        Weight changes apply prospectively — existing customers keep their home supplier (section 4.4).
      </p>
    </div>
  );
}

/** Manual reconciliation trigger for orders with unresolved attempts. */
export function ReconcileButton({ orderId, disabled, label = "Reconcile" }: { orderId: string; disabled?: boolean; label?: string }) {
  const { busy, note, run } = useAction();
  if (disabled) return <span className="text-xs text-brand-muted">—</span>;
  return (
    <span className="inline-flex flex-col">
      <button
        onClick={() => run(`/api/admin/orders/${orderId}/reconcile`, { method: "POST" })}
        disabled={busy}
        className="btn-outline btn-sm"
      >
        {busy ? "Working…" : label}
      </button>
      {note ? <span className="mt-1 text-[10px] font-semibold text-brand-goldHover">{note}</span> : null}
    </span>
  );
}
