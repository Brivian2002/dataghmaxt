"use client";

import { useState } from "react";

export function BloggerPostForm({ kind, scope }: { kind: "marketplace" | "blog"; scope: string }) {
  const [form, setForm] = useState({ title: "", author: "", imageUrl: "", price: "", whatsapp: "", description: "" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  function set(key: keyof typeof form, value: string) { setForm((current) => ({ ...current, [key]: value })); }
  async function publish() {
    setBusy(true); setMessage(null);
    try {
      const response = await fetch("/api/marketplace/posts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, ...form }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not publish");
      setMessage({ ok: true, text: "Published successfully. Your post is saved to this storefront." });
      setForm({ title: "", author: "", imageUrl: "", price: "", whatsapp: "", description: "" });
      window.dispatchEvent(new CustomEvent("store-post-published"));
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : "Could not publish. Please try again." });
    } finally { setBusy(false); }
  }
  return <div className="admin-card p-4 sm:p-5">
    <div className="flex items-center justify-between gap-3"><div><p className="font-extrabold text-white">{kind === "marketplace" ? "Post product" : "Publish article"}</p><p className="text-xs text-slate-400">Store scope: {scope} · Built-in publishing</p></div><span className="chip bg-white/10 text-slate-300">Publish</span></div>
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <input className="input-dark" value={form.title} onChange={(e) => set("title", e.target.value)} placeholder={kind === "marketplace" ? "Product name" : "Article title"} maxLength={120} />
      <input className="input-dark" value={form.author} onChange={(e) => set("author", e.target.value)} placeholder="Author name (optional)" maxLength={80} />
      {kind === "marketplace" ? <input className="input-dark" value={form.price} onChange={(e) => set("price", e.target.value)} placeholder="Price e.g. GHS 150" maxLength={40} /> : null}
      {kind === "marketplace" ? <input className="input-dark" value={form.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} placeholder="Seller WhatsApp" maxLength={30} inputMode="tel" /> : null}
      <input className="input-dark sm:col-span-2" type="url" value={form.imageUrl} onChange={(e) => set("imageUrl", e.target.value)} placeholder="Image URL (optional)" maxLength={500} />
      <textarea className="input-dark min-h-28 sm:col-span-2" value={form.description} onChange={(e) => set("description", e.target.value)} placeholder={kind === "marketplace" ? "Short product description" : "Write the article content"} maxLength={6000} />
    </div>
    <div className="mt-3 flex flex-wrap items-center gap-3"><button className="btn-gold btn-sm" disabled={busy || form.title.trim().length < 3 || form.description.trim().length < 3 || (kind === "marketplace" && (!form.price.trim() || !form.whatsapp.trim()))} onClick={() => void publish()}>{busy ? "Publishing…" : "Publish"}</button>{message ? <span role="status" className={`text-xs font-semibold ${message.ok ? "text-emerald-300" : "text-rose-300"}`}>{message.text}</span> : null}</div>
  </div>;
}
