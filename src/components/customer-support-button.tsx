"use client";

import { usePathname } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import { useDraggableControl } from "@/lib/use-draggable-control";

type GuestMessage = { id: string; body: string; createdAt: string; sender: { role: string } };
type GuestConversation = { id: string; subject: string; status: string; messages: GuestMessage[] };
type StoredAccess = { conversationId: string; token: string };
function accessKey(store: string) { return `dgh:support:${store || "main"}`; }
function formatTime(value: string) { return new Date(value).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); }
function statusClass(status: string) { return status === "resolved" || status === "closed" ? "bg-slate-100 text-slate-600" : status === "waiting_customer" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"; }
function statusLabel(status: string) { return status === "waiting_customer" ? "Waiting for customer" : status.charAt(0).toUpperCase() + status.slice(1); }

export function CustomerSupportButton() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [replyBusy, setReplyBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", whatsapp: "", report: "" });
  const [reply, setReply] = useState("");
  const [conversation, setConversation] = useState<GuestConversation | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const isDashboardPage = pathname.startsWith("/admin") || pathname.startsWith("/reseller") || pathname.startsWith("/dashboard-preview");
  const firstSegment = pathname.split("/").filter(Boolean)[0] ?? "";
  const reserved = new Set(["about", "admin", "api", "blog", "buy", "contact", "login", "marketplace", "orders", "register", "reseller", "resellers", "support", "track", "privacy", "terms", "refunds", "checkout", "payment", "pay", "webhooks", "cron", "products", "public", "auth", "dashboard-preview"]);
  const store = firstSegment && !reserved.has(firstSegment) ? firstSegment : "";
  const drag = useDraggableControl(`dgh:control:support:${isDashboardPage ? "dashboard" : store || "main"}`, { bottom: 88, right: 16, size: 56 });
  const panelStyle = drag.panelStyle(368);
  const currentStore = useRef(store);
  const storeVersion = useRef(0);
  if (currentStore.current !== store) { currentStore.current = store; storeVersion.current += 1; }

  useEffect(() => { const close = () => setOpen(false); window.addEventListener("dgh:close-customer-support", close); return () => window.removeEventListener("dgh:close-customer-support", close); }, []);
  useEffect(() => { setOpen(false); setConversation(null); setReply(""); setNotice(null); setRefreshing(false); setForm({ name: "", whatsapp: "", report: "" }); }, [store]);
  async function refreshThread() {
    const saved = window.localStorage.getItem(accessKey(store)); if (!saved) return;
    const version = storeVersion.current;
    const isCurrent = () => currentStore.current === store && storeVersion.current === version;
    setRefreshing(true);
    try { const access = JSON.parse(saved) as StoredAccess; if (!access.conversationId || !access.token) throw new Error("Invalid support access"); const response = await fetch(`/api/public/support?conversationId=${encodeURIComponent(access.conversationId)}`, { headers: { Authorization: `Bearer ${access.token}` }, cache: "no-store" }); if (!isCurrent()) return; if (!response.ok) { if (response.status === 401) { window.localStorage.removeItem(accessKey(store)); setConversation(null); } return; } const data = await response.json(); if (isCurrent()) setConversation(data.conversation); } catch { /* retain the local thread on transient failures */ } finally { if (isCurrent()) setRefreshing(false); }
  }
  useEffect(() => { if (open) void refreshThread(); }, [open, store]);
  useEffect(() => { if (!open || !conversation) return; const timer = window.setInterval(() => void refreshThread(), 5000); return () => window.clearInterval(timer); }, [open, conversation?.id, store]);
  useEffect(() => { if (!open) return; closeButtonRef.current?.focus(); const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") close(); }; window.addEventListener("keydown", onKeyDown); return () => window.removeEventListener("keydown", onKeyDown); }, [open]);
  function close() { setOpen(false); setNotice(null); }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return; setBusy(true); setNotice(null);
    const version = storeVersion.current;
    const isCurrent = () => currentStore.current === store && storeVersion.current === version;
    try { const saved = window.localStorage.getItem(accessKey(store)); const access = saved ? JSON.parse(saved) as StoredAccess : null; const response = await fetch("/api/public/support", { method: "POST", headers: { "Content-Type": "application/json", ...(access?.token ? { Authorization: `Bearer ${access.token}` } : {}) }, body: JSON.stringify({ ...form, resellerUsername: store || undefined, conversationId: access?.conversationId }) }); const data = await response.json(); if (!response.ok) { if (isCurrent()) setNotice(data.error ?? "We could not send your message"); return; } window.localStorage.setItem(accessKey(store), JSON.stringify({ conversationId: data.conversationId, token: data.token })); if (isCurrent()) { setForm({ name: "", whatsapp: "", report: "" }); await refreshThread(); } } catch { if (isCurrent()) setNotice("Connection problem. Please try again."); } finally { setBusy(false); }
  }
  async function sendReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!reply.trim() || replyBusy) return; const saved = window.localStorage.getItem(accessKey(store)); if (!saved) return; setReplyBusy(true); setNotice(null);
    const version = storeVersion.current;
    const isCurrent = () => currentStore.current === store && storeVersion.current === version;
    try { const access = JSON.parse(saved) as StoredAccess; if (!access.conversationId || !access.token) throw new Error("Invalid support access"); const response = await fetch(`/api/public/support?conversationId=${encodeURIComponent(access.conversationId)}`, { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: `Bearer ${access.token}` }, body: JSON.stringify({ body: reply }) }); const data = await response.json(); if (!response.ok) { if (isCurrent()) setNotice(data.error ?? "We could not send your reply"); return; } if (isCurrent()) { setReply(""); await refreshThread(); } } catch { if (isCurrent()) setNotice("Connection problem. Please try again."); } finally { setReplyBusy(false); }
  }
  const trigger = <button type="button" aria-label={open ? "Close customer support" : "Open customer support"} aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown Alt+ArrowLeft Alt+ArrowRight" title="Drag to move · Alt + arrow keys to reposition" onPointerDown={drag.onPointerDown} onPointerMove={drag.onPointerMove} onPointerUp={drag.onPointerUp} onPointerCancel={drag.onPointerCancel} onKeyDown={drag.onKeyDown} onClick={(event) => { if (drag.onClick(event)) return; if (!open) window.dispatchEvent(new Event("dgh:close-whatsapp")); setOpen((value) => !value); setNotice(null); }} style={drag.style} className={`flex h-14 w-14 touch-none items-center justify-center rounded-full border border-brand-gold bg-brand-navy text-white shadow-card transition-transform hover:scale-105 active:scale-95 focus:outline-none focus:ring-2 focus:ring-brand-gold focus:ring-offset-2 ${drag.style ? "" : "fixed bottom-[5.5rem] right-4 z-[61]"}`}>{open ? <span className="text-2xl leading-none" aria-hidden="true">×</span> : <svg width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 0 1-8 7.5 8.6 8.6 0 0 1-3.4-.7L4 20l1.3-3.5A7.4 7.4 0 0 1 4.5 12 7.5 7.5 0 0 1 12 4.5h.5A7.5 7.5 0 0 1 20 11.5Z" /><path d="M8 11.5h.01M12 11.5h.01M16 11.5h.01" /></svg>}</button>;

  return <>
    {open ? <section role="dialog" aria-modal="true" aria-labelledby="support-chat-title" aria-busy={refreshing} style={panelStyle} className={`flex max-h-[min(44rem,calc(100dvh-12rem))] w-[min(23rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-[1.5rem] border border-brand-line bg-white shadow-2xl animate-fadeUp ${panelStyle ? "" : "fixed bottom-[9.75rem] right-4 z-[80]"}`}>
      <header className="flex items-center gap-3 bg-brand-navy px-5 py-4 text-white"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-gold text-lg font-black text-brand-navy">?</span><div className="min-w-0 flex-1"><p id="support-chat-title" className="font-extrabold">Customer support</p><p className="mt-0.5 truncate text-[11px] text-white/70">{store ? "Store support · private thread" : "DataGHmart support · private thread"}</p></div><button ref={closeButtonRef} type="button" onClick={close} aria-label="Close customer support" className="rounded-full p-2 text-xl leading-none text-white/70 hover:bg-white/10 hover:text-white focus:outline-none focus:ring-2 focus:ring-brand-gold">×</button></header>
      {conversation ? <div className="flex min-h-0 flex-1 flex-col bg-white px-4 py-4 sm:px-5"><div className="mb-3 flex items-center justify-between gap-3"><p className="text-xs font-bold uppercase tracking-[0.14em] text-brand-navy">Your conversation</p><span className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${statusClass(conversation.status)}`}>{statusLabel(conversation.status)}</span></div><div className="max-h-[min(50vh,22rem)] space-y-2 overflow-y-auto pr-1" aria-live="polite">{conversation.messages.map((message) => <div key={message.id} className={`max-w-[88%] break-words rounded-2xl px-3.5 py-2.5 text-sm leading-5 ${message.sender.role === "customer" ? "ml-auto rounded-tr-md bg-brand-navy text-white" : "mr-auto rounded-tl-md bg-brand-mist text-brand-ink"}`}><p className="whitespace-pre-wrap">{message.body}</p><time dateTime={message.createdAt} className="mt-1 block text-[10px] opacity-60">{formatTime(message.createdAt)}</time></div>)}</div><form onSubmit={sendReply} className="mt-3 flex items-end gap-2 border-t border-brand-line pt-3"><label className="sr-only" htmlFor="support-reply">Reply to support</label><textarea id="support-reply" aria-label="Reply to support" className="input min-h-12 flex-1 resize-none" value={reply} onChange={(event) => setReply(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void sendReply(event as unknown as FormEvent<HTMLFormElement>); } }} placeholder="Continue the conversation…" maxLength={2000} /><button type="submit" disabled={replyBusy || !reply.trim()} className="btn-gold min-h-11 px-3">{replyBusy ? "…" : "Send"}</button></form>{notice ? <p role="alert" className="mt-2 text-xs font-semibold text-rose-600">{notice}</p> : null}<p className="mt-2 text-center text-[10px] text-brand-muted">Replies stay private to this browser and support thread.</p></div> : <form onSubmit={submit} className="space-y-3 overflow-y-auto bg-white px-5 py-4"><p className="rounded-2xl rounded-tl-md bg-brand-mist px-4 py-3 text-xs leading-relaxed text-brand-navy">Hi! Send a message to the right store support team without leaving this page. You can return here to see replies.</p>{refreshing ? <p className="text-xs text-brand-muted" role="status">Checking for your conversation…</p> : null}<label className="block text-xs font-bold text-brand-navy" htmlFor="support-name">Your name<input id="support-name" required minLength={2} maxLength={100} className="input mt-1 w-full" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="e.g. Ama Mensah" /></label><label className="block text-xs font-bold text-brand-navy" htmlFor="support-whatsapp">Phone number<input id="support-whatsapp" required className="input mt-1 w-full" value={form.whatsapp} onChange={(event) => setForm({ ...form, whatsapp: event.target.value })} placeholder="024 123 4567" inputMode="tel" /></label><label className="block text-xs font-bold text-brand-navy" htmlFor="support-report">How can we help?<textarea id="support-report" required minLength={5} maxLength={2000} className="input mt-1 min-h-24 w-full resize-none" value={form.report} onChange={(event) => setForm({ ...form, report: event.target.value })} placeholder="Tell us what happened…" /></label>{notice ? <p role="alert" className="text-xs font-semibold text-rose-600">{notice}</p> : null}<button type="submit" disabled={busy} className="btn-gold min-h-11 w-full">{busy ? "Sending…" : "Send to support"}</button><p className="text-center text-[10px] text-brand-muted">Your thread is saved only in this browser for this storefront.</p></form>}
    </section> : null}
    {trigger}
  </>;
}
