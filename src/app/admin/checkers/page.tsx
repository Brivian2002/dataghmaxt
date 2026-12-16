"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { formatGHC } from "@/lib/money";

interface Product { id?: string; name?: string; price?: number; inStock?: boolean; stockCount?: number }
interface Purchase {
  id: string;
  publicReference: string;
  checkerType: string;
  recipient: string;
  quantity: number;
  serialNumber: string | null;
  pin: string | null;
  priceMinor: number;
  status: string;
  upstreamNote: string | null;
  createdAt: string;
}

function maskPhone(canonical: string) {
  return `${canonical.slice(0, 6)}••••${canonical.slice(-3)}`;
}

export default function AdminCheckersPage() {
  const router = useRouter();
  const [products, setProducts] = useState<Product[] | null>(null);
  const [productsNote, setProductsNote] = useState<string | null>(null);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [form, setForm] = useState({ checkerType: "WAEC", phoneNumber: "", quantity: 1 });

  async function load() {
    const res = await fetch("/api/admin/checkers", { cache: "no-store" });
    const data = await res.json();
    if (res.ok) {
      setProducts(data.products ?? null);
      setProductsNote(data.productsNote ?? null);
      setPurchases(data.purchases ?? []);
    } else setNote(data.error ?? "Could not load checkers");
  }

  useEffect(() => { void load(); }, []);

  async function buy() {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/admin/checkers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      setNote(data.detail ?? data.error ?? (res.ok ? "Purchased" : "Purchase failed"));
      if (res.ok) {
        await load();
        router.refresh();
      }
    } finally {
      setBusy(false);
    }
  }

  async function recheck(ref: string) {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/admin/checkers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recheckReference: ref }),
      });
      const data = await res.json();
      setNote(data.detail ?? data.error ?? "Done");
      if (res.ok) await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="card p-6">
          <p className="text-sm font-extrabold text-brand-navy">Buy result checker cards</p>
          <p className="mt-1 text-xs text-brand-muted">WAEC / BECE cards bought with the platform wallet. DataMart&apos;s own SMS delivers the serial + PIN to the customer.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div>
              <p className="label">Type</p>
              <select className="input" value={form.checkerType} onChange={(e) => setForm({ ...form, checkerType: e.target.value })}>
                <option value="WAEC">WAEC</option>
                <option value="BECE">BECE</option>
              </select>
            </div>
            <div>
              <p className="label">Customer number</p>
              <input className="input" inputMode="tel" value={form.phoneNumber} onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })} placeholder="024 123 4567" />
            </div>
            <div>
              <p className="label">Quantity (1-20)</p>
              <input className="input" inputMode="numeric" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) || 1 })} />
            </div>
          </div>
          <button onClick={buy} disabled={busy || !form.phoneNumber} className="btn-gold mt-4">{busy ? "Buying…" : "Buy card(s)"}</button>
          {note ? <p className="mt-2 text-xs font-semibold text-brand-goldHover">{note}</p> : null}
        </div>
        <div className="card p-6">
          <p className="text-sm font-extrabold text-brand-navy">Live stock &amp; prices</p>
          {productsNote ? <p className="mt-2 rounded-xl bg-brand-mist p-3 text-xs text-brand-muted">{productsNote}</p> : null}
          {products?.length ? (
            <div className="mt-3 space-y-2">
              {products.map((p) => (
                <div key={p.name} className="flex items-center justify-between rounded-xl border border-brand-line px-4 py-2.5">
                  <span className="text-sm font-bold text-brand-navy">{p.name}</span>
                  <span className="text-sm font-semibold text-brand-muted">
                    {p.price != null ? formatGHC(Math.round(p.price * 100)) : "—"} · {p.inStock ? `${p.stockCount ?? "?"} in stock` : "out of stock"}
                  </span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>

      <div className="card overflow-hidden p-0">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="border-b border-brand-line bg-brand-mist/60 text-left text-xs uppercase tracking-wider text-brand-muted">
              <th className="px-4 py-3">Reference</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Recipient</th>
              <th className="px-4 py-3">Qty</th>
              <th className="px-4 py-3">Serial / PIN</th>
              <th className="px-4 py-3">Cost</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {purchases.map((p) => (
              <tr key={p.id} className="border-b border-brand-line/70">
                <td className="px-4 py-3 font-mono text-xs">{p.publicReference}</td>
                <td className="px-4 py-3 font-bold">{p.checkerType}</td>
                <td className="px-4 py-3">{maskPhone(p.recipient)}</td>
                <td className="px-4 py-3">{p.quantity}</td>
                <td className="px-4 py-3 font-mono text-[11px] leading-snug">{p.serialNumber ?? "—"} / {p.pin ?? "—"}</td>
                <td className="px-4 py-3">{p.priceMinor ? formatGHC(p.priceMinor) : "—"}</td>
                <td className="px-4 py-3"><span className={`chip ${p.status === "completed" ? "bg-brand-success/15 text-emerald-700" : p.status === "failed" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>{p.status}</span></td>
                <td className="px-4 py-3 text-right">
                  <button onClick={() => recheck(p.publicReference)} disabled={busy} className="btn-outline btn-sm">Re-read</button>
                </td>
              </tr>
            ))}
            {purchases.length === 0 ? (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-sm text-brand-muted">No checker purchases yet.</td></tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
