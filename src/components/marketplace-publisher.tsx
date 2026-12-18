"use client";

import { FormEvent, useState } from "react";

export function MarketplacePublisher() {
  const [form, setForm] = useState({ title: "", imageUrl: "", description: "", price: "", whatsapp: "" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  function update(key: keyof typeof form, value: string) { setForm((current) => ({ ...current, [key]: value })); }
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setMessage(null);
    try {
      const response = await fetch("/api/admin/marketplace", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? "Could not publish product.");
      setForm({ title: "", imageUrl: "", description: "", price: "", whatsapp: "" });
      setMessage({ ok: true, text: `Published “${body.post?.title ?? form.title}” to Blogger. It will appear on storefronts while the marketplace is ON.` });
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : "Could not publish product." });
    } finally { setBusy(false); }
  }

  return <form onSubmit={submit} className="admin-card max-w-3xl p-6">
    <div><p className="text-lg font-extrabold text-white">Post a product to Blogger</p><p className="mt-1 text-sm text-slate-400">Create a structured marketplace listing without leaving the admin dashboard.</p></div>
    <div className="mt-5 grid gap-4 sm:grid-cols-2">
      <label className="sm:col-span-2"><span className="label-dark">Product title</span><input required className="input-dark" placeholder="e.g. Premium Bluetooth Speaker" value={form.title} onChange={(e) => update("title", e.target.value)} /></label>
      <label className="sm:col-span-2"><span className="label-dark">Product image URL</span><input required type="url" className="input-dark" placeholder="https://.../product-image.jpg" value={form.imageUrl} onChange={(e) => update("imageUrl", e.target.value)} /><span className="mt-1 block text-[11px] text-slate-500">Use an HTTPS image URL that Blogger and storefront visitors can access.</span></label>
      <label className="sm:col-span-2"><span className="label-dark">Description</span><textarea required rows={4} className="input-dark resize-y" placeholder="Describe the product, condition, delivery or other useful details..." value={form.description} onChange={(e) => update("description", e.target.value)} /></label>
      <label><span className="label-dark">Price</span><input required className="input-dark" placeholder="GHS 250" value={form.price} onChange={(e) => update("price", e.target.value)} /></label>
      <label><span className="label-dark">WhatsApp number</span><input required className="input-dark" placeholder="024 123 4567" inputMode="tel" value={form.whatsapp} onChange={(e) => update("whatsapp", e.target.value)} /></label>
    </div>
    <div className="mt-5 flex flex-wrap items-center gap-3"><button disabled={busy} className="btn-gold" type="submit">{busy ? "Publishing…" : "Publish product"}</button><span className="text-xs text-slate-500">Posts are created with the server-side Blogger OAuth connection.</span></div>
    {message ? <p className={`mt-4 rounded-xl border px-3 py-2 text-sm font-semibold ${message.ok ? "border-emerald-400/20 bg-emerald-500/10 text-emerald-200" : "border-rose-400/20 bg-rose-500/10 text-rose-200"}`}>{message.text}</p> : null}
  </form>;
}
