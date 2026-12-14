"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatGHC } from "@/lib/money";

export interface PromoPostLite {
  id: string;
  kind: string;
  title: string;
  message: string;
  imageUrl: string | null;
  ctaLabel: string | null;
  ctaUrl: string | null;
  accent: string;
  active: boolean;
  pinned: boolean;
  sortOrder: number;
  updatedAt: string;
}

const EMPTY_FORM = {
  kind: "ad",
  title: "",
  message: "",
  imageUrl: "",
  ctaLabel: "",
  ctaUrl: "",
  accent: "gold",
  pinned: false,
};

type FormState = typeof EMPTY_FORM;

const KIND_CHIP: Record<string, string> = {
  ad: "bg-brand-gold/20 text-brand-goldLight",
  announcement: "bg-blue-500/15 text-blue-300",
};

/** Create / edit / hide / pin / delete ads and announcements shown on the storefront. */
export function AdsManager({ posts }: { posts: PromoPostLite[] }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  function openCreate() {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setShowForm(true);
    setNote(null);
  }

  function openEdit(post: PromoPostLite) {
    setForm({
      kind: post.kind,
      title: post.title,
      message: post.message,
      imageUrl: post.imageUrl ?? "",
      ctaLabel: post.ctaLabel ?? "",
      ctaUrl: post.ctaUrl ?? "",
      accent: post.accent,
      pinned: post.pinned,
    });
    setEditingId(post.id);
    setShowForm(true);
    setNote(null);
  }

  async function save() {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(editingId ? `/api/admin/promo/${editingId}` : "/api/admin/promo", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setNote(data.error ?? "Could not save");
        return;
      }
      setNote(editingId ? "Post updated" : "Post published");
      setShowForm(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function patch(id: string, data: Record<string, unknown>, label: string) {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(`/api/admin/promo/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const body = await res.json();
      setNote(res.ok ? label : body.error ?? "Failed");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm("Delete this post permanently? This cannot be undone.")) return;
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(`/api/admin/promo/${id}`, { method: "DELETE" });
      const body = await res.json();
      setNote(res.ok ? "Post deleted" : body.error ?? "Failed");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2 text-xs font-bold">
          <span className="chip bg-white/5 text-slate-300">{posts.length} total</span>
          <span className="chip bg-emerald-500/15 text-emerald-300">{posts.filter((p) => p.active).length} live</span>
          <span className="chip bg-brand-gold/20 text-brand-goldLight">{posts.filter((p) => p.pinned).length} pinned</span>
        </div>
        <button onClick={openCreate} disabled={showForm} className="btn-gold">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          New post
        </button>
      </div>

      {note ? <p className="rounded-xl border border-brand-gold/30 bg-brand-gold/10 px-4 py-2.5 text-sm font-semibold text-brand-goldLight">{note}</p> : null}

      {showForm ? (
        <div className="admin-card p-5 sm:p-6">
          <p className="text-base font-extrabold text-white">{editingId ? "Edit post" : "New post"}</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <p className="label-dark">Type</p>
              <select className="input-dark" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                <option value="ad">Ad - product promotion (homepage cards)</option>
                <option value="announcement">Announcement - site ticker bar</option>
              </select>
            </div>
            <div>
              <p className="label-dark">Accent colour</p>
              <select className="input-dark" value={form.accent} onChange={(e) => setForm({ ...form, accent: e.target.value })}>
                <option value="gold">Gold</option>
                <option value="navy">Navy</option>
                <option value="success">Green</option>
                <option value="info">Blue</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <p className="label-dark">Title</p>
              <input className="input-dark" placeholder="e.g. MTN 10GB price drop" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <p className="label-dark">Message</p>
              <textarea className="input-dark min-h-[90px]" placeholder="Short, punchy message shown to customers" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <p className="label-dark">Image URL (optional - ads only)</p>
              <input className="input-dark" placeholder="https://..." value={form.imageUrl} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} />
            </div>
            <div>
              <p className="label-dark">Button label (optional)</p>
              <input className="input-dark" placeholder="e.g. Buy now" value={form.ctaLabel} onChange={(e) => setForm({ ...form, ctaLabel: e.target.value })} />
            </div>
            <div>
              <p className="label-dark">Button link (optional)</p>
              <input className="input-dark" placeholder="/buy or https://..." value={form.ctaUrl} onChange={(e) => setForm({ ...form, ctaUrl: e.target.value })} />
            </div>
          </div>
          <label className="mt-4 flex w-fit cursor-pointer items-center gap-3">
            <input type="checkbox" checked={form.pinned} onChange={(e) => setForm({ ...form, pinned: e.target.checked })} className="h-4 w-4 accent-[#FFC400]" />
            <span className="text-sm font-semibold text-white">Pin as popup offer (pops up once per visitor session)</span>
          </label>
          <div className="mt-5 flex gap-3">
            <button onClick={save} disabled={busy} className="btn-gold">{busy ? "Saving..." : editingId ? "Save changes" : "Publish"}</button>
            <button onClick={() => { setShowForm(false); setEditingId(null); }} className="btn-outline !border-white/20 !bg-transparent !text-white hover:!border-white/50">Cancel</button>
          </div>
        </div>
      ) : null}

      <div className="space-y-3">
        {posts.map((post) => (
          <div key={post.id} className={`admin-card admin-card-hover overflow-hidden p-5 ${post.active ? "" : "opacity-60"}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`chip ${KIND_CHIP[post.kind] ?? "bg-white/10 text-slate-300"}`}>{post.kind === "ad" ? "Ad" : "Announcement"}</span>
                  {post.pinned ? <span className="chip bg-brand-gold/20 text-brand-goldLight">Pinned popup</span> : null}
                  <span className={`chip ${post.active ? "bg-emerald-500/15 text-emerald-300" : "bg-white/10 text-slate-400"}`}>{post.active ? "Live" : "Hidden"}</span>
                </div>
                <p className="mt-2 font-extrabold text-white">{post.title}</p>
                <p className="mt-1 text-sm leading-relaxed text-slate-400">{post.message}</p>
                {post.ctaUrl && post.ctaLabel ? <p className="mt-2 text-xs font-semibold text-brand-goldLight">Button: {post.ctaLabel} → {post.ctaUrl}</p> : null}
                {post.imageUrl ? <p className="mt-1 text-xs text-slate-500">Image attached</p> : null}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <button onClick={() => openEdit(post)} className="btn-ghost !border-white/15 !bg-white/5 !text-white hover:!border-brand-gold/50" disabled={busy}>Edit</button>
                <button
                  onClick={() => patch(post.id, { active: !post.active }, post.active ? "Post hidden" : "Post is live")}
                  disabled={busy}
                  className={`btn-ghost !border-white/15 !bg-white/5 hover:!border-amber-400/50 ${post.active ? "!text-amber-300" : "!text-emerald-300"}`}
                >
                  {post.active ? "Hide" : "Show"}
                </button>
                <button
                  onClick={() => patch(post.id, { pinned: !post.pinned }, post.pinned ? "Unpinned" : "Pinned as popup")}
                  disabled={busy}
                  className="btn-ghost !border-white/15 !bg-white/5 !text-white hover:!border-brand-gold/50"
                >
                  {post.pinned ? "Unpin" : "Pin"}
                </button>
                <button onClick={() => remove(post.id)} disabled={busy} className="btn-danger">Delete</button>
              </div>
            </div>
            <p className="mt-3 text-[11px] text-slate-500">Updated {new Date(post.updatedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</p>
          </div>
        ))}
        {posts.length === 0 ? (
          <div className="admin-card p-10 text-center">
            <p className="text-lg font-extrabold text-white">No ads or announcements yet</p>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">
              Post product promotions and site-wide announcements here. Ads appear on the homepage; announcements scroll in the ticker bar under the site header.
            </p>
            <button onClick={openCreate} className="btn-gold mt-5">Create your first post</button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Small helper reused by the products manager for price formatting. */
export { formatGHC };
