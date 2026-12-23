"use client";

import { usePathname } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { createPortal } from "react-dom";

export function CustomerSupportButton() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", whatsapp: "", report: "" });
  const isDashboardPage = pathname.startsWith("/admin") || pathname.startsWith("/reseller") || pathname.startsWith("/dashboard-preview");
  const [dashboardAnchor, setDashboardAnchor] = useState<HTMLElement | null>(null);
  const firstSegment = pathname.split("/").filter(Boolean)[0] ?? "";
  const reserved = new Set(["about", "admin", "api", "blog", "buy", "contact", "login", "marketplace", "orders", "register", "reseller", "resellers", "support", "track", "privacy", "terms", "refunds", "checkout", "payment", "pay", "webhooks", "cron", "products", "public", "auth", "dashboard-preview"]);
  const store = firstSegment && !reserved.has(firstSegment) ? firstSegment : "";

  useEffect(() => {
    const close = () => setOpen(false);
    window.addEventListener("dgh:close-customer-support", close);
    return () => window.removeEventListener("dgh:close-customer-support", close);
  }, []);

  useEffect(() => {
    setDashboardAnchor(isDashboardPage ? document.getElementById("dashboard-support-anchor") : null);
  }, [isDashboardPage, pathname]);

  function close() {
    setOpen(false);
    setNotice(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setNotice(null);
    try {
      const response = await fetch("/api/public/support", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, store: store || undefined }) });
      const data = await response.json();
      if (!response.ok) { setNotice(data.error ?? "We could not send your message"); return; }
      setSent(true);
      setForm({ name: "", whatsapp: "", report: "" });
    } catch { setNotice("Connection problem. Please try again."); }
    finally { setBusy(false); }
  }

  const trigger = <button type="button" aria-label={open ? "Close customer support" : "Open customer support"} title="Customer support" onClick={() => { if (!open) window.dispatchEvent(new Event("dgh:close-whatsapp")); setOpen((value) => !value); setSent(false); setNotice(null); }} className={`flex items-center justify-center transition-transform hover:scale-105 active:scale-95 ${isDashboardPage ? "h-9 w-9 rounded-lg border border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50" : "fixed bottom-20 right-4 z-[59] h-14 w-14 rounded-full bg-brand-navy text-white shadow-card sm:bottom-24 sm:right-6"}`}>{open ? <span className="text-2xl leading-none">×</span> : <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 0 1-8 7.5 8.6 8.6 0 0 1-3.4-.7L4 20l1.3-3.5A7.4 7.4 0 0 1 4.5 12 7.5 7.5 0 0 1 12 4.5h.5A7.5 7.5 0 0 1 20 11.5Z" /><path d="M8 11.5h.01M12 11.5h.01M16 11.5h.01" /></svg>}</button>;
    return <>
    {open ? <section role="dialog" aria-modal="true" aria-labelledby="support-chat-title" className="fixed bottom-20 right-4 z-[61] w-[min(21rem,calc(100vw-2rem))] overflow-hidden rounded-3xl border border-brand-line bg-white shadow-2xl animate-fadeUp sm:bottom-24 sm:right-6">
      <header className="flex items-center gap-3 bg-brand-navy px-5 py-4 text-white"><span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-gold text-brand-navy"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 0 1-8 7.5 8.6 8.6 0 0 1-3.4-.7L4 20l1.3-3.5A7.4 7.4 0 0 1 4.5 12 7.5 7.5 0 0 1 12 4.5h.5A7.5 7.5 0 0 1 20 11.5Z" /><path d="M8 11.5h.01M12 11.5h.01M16 11.5h.01" /></svg></span><div className="min-w-0 flex-1"><p id="support-chat-title" className="font-extrabold">Customer support</p><p className="text-[11px] text-white/70">{store ? "Store support · messages stay here" : "DataGHmart support · messages stay here"}</p></div><button type="button" onClick={close} aria-label="Close customer support" className="rounded-full p-1.5 text-white/70 hover:bg-white/10 hover:text-white">×</button></header>
      {sent ? <div className="space-y-4 bg-white px-5 py-6"><div className="rounded-2xl rounded-tl-md bg-brand-mist px-4 py-3 text-sm leading-relaxed text-brand-ink">Thanks, we received your message and routed it to the right store support inbox. Our team will use your WhatsApp number to get in touch.</div><button type="button" onClick={() => setSent(false)} className="btn-gold w-full">Send another message</button></div> : <form onSubmit={submit} className="space-y-3 bg-white px-5 py-4"><p className="rounded-2xl rounded-tl-md bg-brand-mist px-4 py-3 text-xs leading-relaxed text-brand-ink">Hi! Send a message to the right store support team without leaving this page.</p><label className="block text-xs font-bold text-brand-navy">Your name<input required minLength={2} maxLength={100} className="input mt-1 w-full" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g. Ama Mensah" /></label><label className="block text-xs font-bold text-brand-navy">WhatsApp number<input required className="input mt-1 w-full" value={form.whatsapp} onChange={(event) => setForm({ ...form, whatsapp: event.target.value })} placeholder="024 123 4567" inputMode="tel" /></label><label className="block text-xs font-bold text-brand-navy">How can we help?<textarea required minLength={5} maxLength={2000} className="input mt-1 min-h-24 w-full resize-none" value={form.report} onChange={(event) => setForm({ ...form, report: event.target.value })} placeholder="Tell us what happened…" /></label>{notice ? <p role="alert" className="text-xs font-semibold text-rose-600">{notice}</p> : null}<button type="submit" disabled={busy} className="btn-gold w-full">{busy ? "Sending…" : "Send to support"}</button><p className="text-center text-[10px] text-brand-muted">Your message is routed inside this website. WhatsApp is used only so the support team can contact you.</p></form>}
    </section> : null}
    {isDashboardPage ? (dashboardAnchor ? createPortal(trigger, dashboardAnchor) : null) : trigger}
  </>;
}
