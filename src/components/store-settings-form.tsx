"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export interface StoreSettings {
  storeName: string;
  username: string;
  storeTagline: string;
  storeWhatsApp: string;
  storeLogoUrl: string;
  storeAbout: string;
  storeSupportPhone: string;
}

/** White-label store editor: name, URL slug, logo, WhatsApp, about, support. */
export function StoreSettingsForm({ initial }: { initial: StoreSettings }) {
  const router = useRouter();
  const [form, setForm] = useState<StoreSettings>(initial);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  function set<K extends keyof StoreSettings>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function save() {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch("/api/reseller/store-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setNote({ ok: false, text: data.error ?? "Could not save store settings" });
        return;
      }
      setNote({ ok: true, text: "Store saved - your dashboard and storefront now use this identity" });
      router.refresh();
    } catch {
      setNote({ ok: false, text: "Could not reach the server. Check your connection and try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="admin-card p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <p className="label">Store name</p>
            <input className="input" value={form.storeName} onChange={(e) => set("storeName", e.target.value)} placeholder="e.g. Ama Data Hub" maxLength={60} />
            <p className="mt-1 text-xs text-brand-muted">Shown in your dashboard, on your storefront and in order confirmations.</p>
          </div>
          <div className="sm:col-span-2">
            <p className="label">Store URL (username)</p>
            <div className="flex items-center gap-2">
              <span className="shrink-0 rounded-lg bg-white/10 px-3 py-2 text-sm font-semibold text-slate-300">/</span>
              <input className="input" value={form.username} onChange={(e) => set("username", e.target.value.toLowerCase())} placeholder="ama-data-hub" maxLength={30} />
            </div>
            <p className="mt-1 text-xs text-brand-muted">3-30 lowercase letters, numbers or hyphens. Changing it moves your public storefront.</p>
          </div>
          <div>
            <p className="label">Logo URL (optional)</p>
            <input className="input" value={form.storeLogoUrl} onChange={(e) => set("storeLogoUrl", e.target.value)} placeholder="https://…/logo.png" />
            <p className="mt-1 text-xs text-brand-muted">https image (.png .jpg .webp .gif .svg). Without one, your initials are used.</p>
          </div>
          <div>
            <p className="label">WhatsApp number</p>
            <input className="input" type="tel" inputMode="tel" autoComplete="tel" value={form.storeWhatsApp} onChange={(e) => set("storeWhatsApp", e.target.value)} placeholder="024 123 4567 or +233 24 123 4567" maxLength={30} />
            <p className="mt-1 text-xs text-brand-muted">Use local or international format; spaces, +, dashes and parentheses are accepted.</p>
          </div>
          <div>
            <p className="label">Support phone (optional)</p>
            <input className="input" type="tel" inputMode="tel" autoComplete="tel" value={form.storeSupportPhone} onChange={(e) => set("storeSupportPhone", e.target.value)} placeholder="024 123 4567 or +233 24 123 4567" maxLength={30} />
          </div>
          <div>
            <p className="label">Tagline (optional)</p>
            <input className="input" value={form.storeTagline} onChange={(e) => set("storeTagline", e.target.value)} placeholder="Ghana's fastest data store" maxLength={160} />
          </div>
          <div className="sm:col-span-2">
            <p className="label">About your store (optional)</p>
            <textarea className="input min-h-24" value={form.storeAbout} onChange={(e) => set("storeAbout", e.target.value)} placeholder="Tell customers who you are, your delivery areas and working hours…" maxLength={600} />
          </div>
        </div>
        <div className="mt-5 flex items-center gap-3">
          <button onClick={save} disabled={busy} className="btn-gold">{busy ? "Saving…" : "Save store settings"}</button>
          {note ? <p className={`text-xs font-semibold ${note.ok ? "text-emerald-300" : "text-red-300"}`}>{note.text}</p> : null}
        </div>
      </div>

      {/* live preview */}
      <aside className="admin-card p-6">
        <p className="text-sm font-extrabold text-white">Storefront preview</p>
        <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-4">
          <div className="flex items-center gap-3">
            {form.storeLogoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- preview of arbitrary https logo
              <img src={form.storeLogoUrl} alt="Logo preview" className="h-10 w-10 rounded-xl bg-white object-cover" />
            ) : (
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-gold text-sm font-black text-brand-navy">
                {form.storeName.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "S"}
              </span>
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold text-white">{form.storeName || "Your store name"}</p>
              <p className="truncate text-xs text-brand-fog">{form.storeTagline || "Your tagline appears here"}</p>
            </div>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-brand-fog/80">{form.storeAbout || "Your about text appears on the storefront hero."}</p>
          <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-semibold text-brand-fog">
            <span className="rounded-full bg-white/10 px-2.5 py-1">/{form.username || "store-url"}</span>
            {form.storeWhatsApp ? <span className="rounded-full bg-white/10 px-2.5 py-1">WhatsApp {form.storeWhatsApp}</span> : null}
          </div>
        </div>
        <a href={`/${form.username}`} target="_blank" rel="noopener noreferrer" className="btn-outline mt-4 w-full">Open live storefront ↗</a>
      </aside>
    </div>
  );
}
