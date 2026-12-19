"use client";

import { useEffect, useState } from "react";

type ContentKind = "marketplace" | "blog";
type StorePost = { id: string; title: string; content: string; description?: string; author?: string; imageUrl?: string; price?: string; whatsapp?: string; published?: string; labels?: string[]; kind?: ContentKind };
const emptyForm = { title: "", author: "", imageUrl: "", price: "", whatsapp: "", description: "" };

export function StorePublisher({ scope }: { scope: string }) {
  const [kind, setKind] = useState<ContentKind>("marketplace");
  const [form, setForm] = useState(emptyForm);
  const [posts, setPosts] = useState<StorePost[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  async function loadPosts(selectedKind = kind) {
    setLoading(true);
    try {
      const response = await fetch(`/api/marketplace/posts?kind=${selectedKind}`, { cache: "no-store" });
      const data = await response.json();
      if (response.ok) setPosts(data.posts ?? []);
      else setPosts([]);
    } catch { setPosts([]); }
    finally { setLoading(false); }
  }
  useEffect(() => { void loadPosts(kind); }, [kind]);
  function set(key: keyof typeof form, value: string) { setForm((current) => ({ ...current, [key]: value })); }

  async function publish() {
    setBusy(true); setMessage(null);
    try {
      const response = await fetch(editingId ? `/api/marketplace/posts/${encodeURIComponent(editingId)}` : "/api/marketplace/posts", { method: editingId ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, ...form }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save this post.");
      setMessage({ ok: true, text: editingId ? (data.bloggerSynced ? "Changes saved and synchronized." : "Changes saved to this storefront.") : data.bloggerSynced ? "Saved and published to this storefront; Blogger was synchronized." : "Saved and published to this storefront. Blogger sync is optional and was not completed." });
      setForm(emptyForm);
      setEditingId(null);
      await loadPosts(kind);
      window.dispatchEvent(new CustomEvent("store-post-published"));
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : "Could not save this post." });
    } finally { setBusy(false); }
  }

  function edit(post: StorePost) {
    setEditingId(post.id);
    setKind(post.kind ?? kind);
    setForm({ title: post.title, author: post.author ?? "", imageUrl: post.imageUrl ?? "", price: post.price ?? "", whatsapp: post.whatsapp ?? "", description: post.description ?? post.content });
    setMessage(null);
    document.getElementById("store-publisher-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function cancelEdit() {
    setEditingId(null);
    setForm(emptyForm);
    setMessage(null);
  }

  async function remove(post: StorePost) {
    if (!window.confirm(`Delete “${post.title}” from this storefront?`)) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/marketplace/posts/${encodeURIComponent(post.id)}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Could not delete this post.");
      setMessage({ ok: true, text: "Post removed from this storefront." });
      await loadPosts(kind);
    } catch (error) { setMessage({ ok: false, text: error instanceof Error ? error.message : "Could not delete this post." }); }
    finally { setBusy(false); }
  }

  const product = kind === "marketplace";
  return <div className="space-y-4">
    <section className="admin-card overflow-hidden">
      <div className="border-b border-white/10 p-4 sm:p-5">
        <p className="text-xs font-black uppercase tracking-[0.16em] text-brand-goldLight">Store content</p>
        <h2 className="mt-1 text-lg font-extrabold text-white">One place to publish</h2>
        <p className="mt-1 text-xs text-slate-400">Choose a content type. Products appear in Marketplace; articles appear in Blog. Saved posts are tied to {scope === "main" ? "the main store" : `/${scope}`}.</p>
        <div className="mt-4 inline-flex flex-wrap gap-2 rounded-2xl bg-white/5 p-1.5" role="group" aria-label="Choose content type">
          <button type="button" onClick={() => { if (editingId) cancelEdit(); setKind("marketplace"); setMessage(null); }} aria-pressed={product} className={`rounded-xl px-4 py-2 text-sm font-extrabold ${product ? "bg-brand-gold text-brand-navy" : "text-slate-300 hover:bg-white/10"}`}>Product · Marketplace</button>
          <button type="button" onClick={() => { if (editingId) cancelEdit(); setKind("blog"); setMessage(null); }} aria-pressed={!product} className={`rounded-xl px-4 py-2 text-sm font-extrabold ${!product ? "bg-brand-gold text-brand-navy" : "text-slate-300 hover:bg-white/10"}`}>Blog · Articles</button>
        </div>
      </div>
      <div id="store-publisher-form" className="p-4 sm:p-5">
        {editingId ? <div className="mb-4 flex items-center justify-between rounded-xl border border-brand-gold/30 bg-brand-gold/10 px-3 py-2"><span className="text-xs font-bold text-brand-goldLight">Editing saved {product ? "product" : "article"} · all original fields loaded</span><button type="button" onClick={cancelEdit} disabled={busy} className="text-xs font-bold text-slate-300 underline">Cancel edit</button></div> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs font-semibold text-slate-300"><span>{product ? "Product name" : "Article title"}</span><input className="input-dark w-full" value={form.title} onChange={(e) => set("title", e.target.value)} placeholder={product ? "e.g. Wireless earbuds" : "e.g. Staying connected on the go"} maxLength={120} /></label>
          <label className="space-y-1 text-xs font-semibold text-slate-300"><span>{product ? "Seller / author" : "Author name"}</span><input className="input-dark w-full" value={form.author} onChange={(e) => set("author", e.target.value)} placeholder="Name shown publicly" maxLength={80} /></label>
          {product ? <label className="space-y-1 text-xs font-semibold text-slate-300"><span>Price (GHS)</span><input className="input-dark w-full" value={form.price} onChange={(e) => set("price", e.target.value)} placeholder="e.g. 150" maxLength={40} /></label> : null}
          {product ? <label className="space-y-1 text-xs font-semibold text-slate-300"><span>Seller WhatsApp</span><input className="input-dark w-full" value={form.whatsapp} onChange={(e) => set("whatsapp", e.target.value)} placeholder="024 393 2833" maxLength={30} inputMode="tel" /></label> : null}
          <label className="space-y-1 text-xs font-semibold text-slate-300 sm:col-span-2"><span>{product ? "Product image URL (optional)" : "Featured image URL (optional)"}</span><input className="input-dark w-full" type="url" value={form.imageUrl} onChange={(e) => set("imageUrl", e.target.value)} placeholder="https://…" maxLength={500} /></label>
          <label className="space-y-1 text-xs font-semibold text-slate-300 sm:col-span-2"><span>{product ? "Short description" : "Article content"}</span><textarea className="input-dark min-h-36 w-full" value={form.description} onChange={(e) => set("description", e.target.value)} placeholder={product ? "Describe the product and its condition…" : "Write the article for your store blog…"} maxLength={6000} /></label>
        </div>
        {product && form.title.trim() ? <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-3"><p className="text-[10px] font-black uppercase tracking-[0.14em] text-brand-goldLight">Product card preview</p><div className="mt-2 flex items-center gap-3">{form.imageUrl ? <img src={form.imageUrl} alt="" className="h-16 w-16 rounded-xl object-cover" /> : <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-white/10 text-xs text-slate-400">Image</div>}<div className="min-w-0"><p className="truncate font-bold text-white">{form.title}</p><p className="line-clamp-2 text-xs text-slate-400">{form.description || "Product description preview"}</p><p className="mt-1 text-xs font-extrabold text-brand-goldLight">{form.price || "Price"}</p></div></div></div> : null}
        <div className="mt-4 flex flex-wrap items-center gap-3"><button className="btn-gold btn-sm" disabled={busy || form.title.trim().length < 3 || form.description.trim().length < 3 || (product && (!form.price.trim() || !form.whatsapp.trim()))} onClick={() => void publish()}>{busy ? "Saving…" : editingId ? "Save changes" : product ? "Publish product" : "Publish article"}</button>{editingId ? <button type="button" className="btn-outline-dark btn-sm" disabled={busy} onClick={cancelEdit}>Cancel</button> : null}{message ? <span role="status" className={`text-xs font-semibold ${message.ok ? "text-emerald-300" : "text-rose-300"}`}>{message.text}</span> : null}</div>
      </div>
    </section>

    <section className="admin-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-extrabold text-white">Saved {product ? "products" : "articles"}</h3><p className="mt-1 text-xs text-slate-400">This filtered list contains posts saved for {scope === "main" ? "the main store" : `/${scope}`}.</p></div><span className="rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-slate-300">{loading ? "Loading…" : `${posts.length} saved`}</span></div>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {posts.map((post) => <article key={post.id} className="flex min-w-0 gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
          {product && post.imageUrl ? <img src={post.imageUrl} alt="" className="h-16 w-16 shrink-0 rounded-xl object-cover" /> : null}
          <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><span className="rounded-full bg-brand-gold/15 px-2 py-0.5 text-[10px] font-black uppercase text-brand-goldLight">{product ? "Product" : "Blog"}</span>{post.published ? <time className="text-[10px] text-slate-400">{new Date(post.published).toLocaleDateString("en-GB")}</time> : null}</div><h4 className="mt-1 truncate text-sm font-extrabold text-white">{post.title}</h4><p className="mt-1 line-clamp-2 text-xs text-slate-400">{post.description ?? post.content}</p><div className="mt-2 flex gap-2"><button type="button" disabled={busy} onClick={() => edit(post)} className="btn-outline-dark btn-sm">Edit</button><button type="button" disabled={busy} onClick={() => void remove(post)} className="btn-ghost-dark btn-sm">Delete</button></div></div>
        </article>)}
        {!loading && posts.length === 0 ? <p className="rounded-xl border border-dashed border-white/15 p-5 text-center text-xs text-slate-400 md:col-span-2">No {product ? "products" : "articles"} saved yet. New posts will appear in this list after publishing.</p> : null}
      </div>
    </section>
  </div>;
}
