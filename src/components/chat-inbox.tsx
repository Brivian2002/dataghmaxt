"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

type Message = { id: string; body: string; createdAt: string; sender: { email: string; role: string } };
type Conversation = {
  id: string;
  subject: string;
  status: string;
  archivedAt: string | null;
  updatedAt: string;
  messages: Message[];
  reseller?: { id: string; storeName: string | null; username: string; userId: string; storeLogoUrl: string | null } | null;
  customer?: { name: string | null; normalizedPhone: string; userId: string | null } | null;
};
type ResellerContact = { id: string; storeName: string | null; username: string; storeLogoUrl?: string | null; status: string };
type Props = { title: string; subtitle: string; allowNew?: boolean; adminMode?: boolean; staffReplies?: boolean; mode?: "private" | "customer"; storeSlug?: string };

type ChatStatus = "open" | "waiting_customer" | "resolved" | "closed";
type DeleteTarget = { id: string; updatedAt: string };

function initials(label: string) {
  return label.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "?";
}
function displayName(conversation: Conversation, adminMode: boolean, mode: "private" | "customer") {
  if (adminMode && conversation.reseller) return conversation.reseller.storeName || `@${conversation.reseller.username}`;
  if (mode === "customer" && !conversation.customer) return conversation.subject.split(" — ")[0]?.trim() || "Customer";
  if (!adminMode && !conversation.customer) return "DataGHmart Admin";
  if (conversation.customer) return conversation.customer.name || conversation.customer.normalizedPhone;
  return conversation.subject;
}
function roleLabel(role: string) { return role === "customer" ? "Customer" : role === "reseller" ? "Reseller" : "Admin"; }
function isIncoming(role: string, adminMode: boolean, staffReplies: boolean) { return staffReplies || adminMode ? role !== "admin" && role !== "super_admin" : role !== "reseller"; }
function formatTime(value: string) { return new Date(value).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); }
function statusLabel(status: string) { return status === "waiting_customer" ? "Waiting for customer" : status.charAt(0).toUpperCase() + status.slice(1); }
function statusClass(status: string) { return status === "resolved" || status === "closed" ? "bg-slate-200 text-slate-600" : status === "waiting_customer" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"; }

export function ChatInbox({ title, subtitle, allowNew = true, adminMode = false, staffReplies = adminMode, mode = "private", storeSlug }: Props) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [resellers, setResellers] = useState<ResellerContact[]>([]);
  const [unreadByConversation, setUnreadByConversation] = useState<Record<string, number>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedResellerId, setSelectedResellerId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [subject, setSubject] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [mobileChat, setMobileChat] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showArchived, setShowArchived] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const polling = useRef(false);
  const selectedIdRef = useRef<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => { selectedIdRef.current = selectedId; }, [selectedId]);

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    if (!quiet) setLoadError(false);
    try {
      const response = await fetch(`/api/messages?mode=${mode}&archived=${showArchived ? "1" : "0"}`, { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (response.ok) {
        setConversations(data.conversations ?? []); setUnreadByConversation(data.unreadByConversation ?? {});
        if (adminMode) {
          const resellerResponse = await fetch("/api/admin/resellers", { cache: "no-store" });
          const resellerData = await resellerResponse.json().catch(() => ({}));
          if (resellerResponse.ok) setResellers((resellerData.resellers ?? []).filter((reseller: ResellerContact) => reseller.status === "active"));
          else if (!quiet) { setLoadError(true); setNotice(resellerData.error ?? "Could not load reseller contacts"); }
        }
        const currentId = selectedIdRef.current;
        const currentExists = Boolean(currentId && data.conversations?.some((conversation: Conversation) => conversation.id === currentId));
        if (currentExists) return;
        const nextId = adminMode ? null : data.conversations?.[0]?.id ?? null;
        selectedIdRef.current = nextId;
        setSelectedId(nextId);
      } else if (!quiet) { setLoadError(true); setNotice(data.error ?? "Could not load messages"); }
    } catch { if (!quiet) { setLoadError(true); setNotice("Messages could not be loaded. Check your connection and try again."); } }
    finally { if (!quiet) setLoading(false); }
  }, [adminMode, mode, showArchived]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    let active = true;
    const refresh = async () => { if (!active || document.visibilityState !== "visible" || polling.current) return; polling.current = true; try { await load(true); } finally { polling.current = false; } };
    const timer = window.setInterval(() => { void refresh(); }, 5000);
    document.addEventListener("visibilitychange", refresh);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [load]);

  const selected = useMemo(() => conversations.find((conversation) => conversation.id === selectedId) ?? null, [conversations, selectedId]);
  const selectedReseller = useMemo(() => resellers.find((reseller) => reseller.id === selectedResellerId) ?? null, [resellers, selectedResellerId]);
  const filteredConversations = useMemo(() => conversations.filter((conversation) => `${displayName(conversation, adminMode, mode)} ${conversation.subject} ${conversation.customer?.normalizedPhone ?? ""} ${conversation.messages.at(-1)?.body ?? ""}`.toLowerCase().includes(search.trim().toLowerCase())), [adminMode, conversations, mode, search]);
  const filteredResellers = useMemo(() => resellers.filter((reseller) => `${reseller.storeName ?? ""} ${reseller.username}`.toLowerCase().includes(search.trim().toLowerCase())), [resellers, search]);
  const activeName = selected ? displayName(selected, adminMode, mode) : selectedReseller ? selectedReseller.storeName || `@${selectedReseller.username}` : adminMode ? "Select a reseller" : "DataGHmart Admin";
  const activeCustomer = selected?.customer ?? null;
  const contactList = adminMode ? filteredResellers : filteredConversations;

  useEffect(() => { if (selected) messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [selected?.id, selected?.messages.length]);
  async function selectConversation(id: string) {
    selectedIdRef.current = id;
    setSelectedId(id); setSelectedResellerId(null); setMobileChat(true);
    if (!(unreadByConversation[id] > 0)) return;
    try {
      const response = await fetch("/api/notifications", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId: id }) });
      if (response.ok) setUnreadByConversation((current) => ({ ...current, [id]: 0 }));
      else setNotice("Conversation opened, but its notification could not be marked read.");
    } catch { setNotice("Conversation opened, but its notification could not be marked read."); }
  }
  function selectReseller(id: string) {
    const existing = conversations.find((conversation) => conversation.reseller?.id === id && !conversation.customer);
    if (existing) void selectConversation(existing.id); else { selectedIdRef.current = null; setSelectedId(null); setSelectedResellerId(id); setMobileChat(true); setNotice(null); }
  }
  async function send() {
    if (!text.trim() || busy || (mode === "customer" && !selected) || (adminMode && !selected && !selectedReseller)) return;
    setBusy(true); setNotice(null);
    try {
      const response = await fetch("/api/messages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId: selected?.id, resellerUsername: selectedReseller?.username ?? storeSlug, body: text, subject: subject || undefined }) });
      const data = await response.json();
      if (!response.ok) { setNotice(data.error ?? "Could not send message"); return; }
      setText(""); setSubject(""); selectedIdRef.current = data.conversationId; setSelectedId(data.conversationId); setSelectedResellerId(null); await load();
    } catch { setNotice("Message could not be sent. Check your connection and try again."); } finally { setBusy(false); }
  }
  async function updateStatus(status: ChatStatus) {
    if (!selected || statusBusy) return;
    setStatusBusy(true); setNotice(null);
    try {
      const response = await fetch("/api/messages", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId: selected.id, status }) });
      const data = await response.json(); if (!response.ok) { setNotice(data.error ?? "Could not update chat status"); return; } await load();
    } catch { setNotice("Chat status could not be updated. Check your connection and try again."); } finally { setStatusBusy(false); }
  }

  async function archiveSelected() {
    if (!selected || statusBusy) return;
    const action = selected.archivedAt ? "restore" : "archive";
    setStatusBusy(true); setNotice(null);
    try {
      const response = await fetch("/api/messages", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId: selected.id, action }) });
      const data = await response.json();
      if (!response.ok) { setNotice(data.error ?? "Could not update the support archive"); return; }
      setNotice(action === "archive" ? "Support thread archived." : "Support thread restored to the inbox.");
      await load();
    } catch { setNotice("The support archive could not be updated. Check your connection and try again."); } finally { setStatusBusy(false); }
  }

  async function deleteSupportThread() {
    if (!deleteTarget || !deleteConfirmed || deleteBusy) return;
    setDeleteBusy(true); setNotice(null);
    try {
      const response = await fetch("/api/messages", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId: deleteTarget.id, confirmation: "DELETE", expectedUpdatedAt: deleteTarget.updatedAt }) });
      const data = await response.json();
      if (!response.ok) { setNotice(data.error ?? "Could not delete this support thread"); return; }
      setDeleteTarget(null); setDeleteConfirmed(false); setSelectedId(null); selectedIdRef.current = null; setMobileChat(false);
      setNotice("Support thread permanently deleted.");
      await load();
    } catch { setNotice("The support thread could not be deleted. Check your connection and try again."); } finally { setDeleteBusy(false); }
  }

  return <div className="space-y-5">
    <header><h1 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">{title}</h1><p className="mt-1 max-w-2xl text-sm text-slate-300">{subtitle}</p></header>
    {mode === "customer" ? <div className="flex flex-wrap items-center justify-between gap-2"><button type="button" aria-pressed={showArchived} onClick={() => { setShowArchived((value) => !value); setSelectedId(null); selectedIdRef.current = null; setMobileChat(false); setNotice(null); }} className="min-h-10 rounded-xl border border-white/10 bg-[#141f2a] px-4 text-xs font-bold text-slate-100 transition hover:border-lime-400/50 hover:bg-white/5 focus:outline-none focus:ring-2 focus:ring-lime-400">{showArchived ? "Back to active inbox" : "View archived threads"}</button>{selected ? <div className="flex flex-wrap gap-2"><button type="button" disabled={statusBusy} onClick={() => void archiveSelected()} className="min-h-10 rounded-xl border border-white/15 bg-[#141f2a] px-4 text-xs font-bold text-slate-100 transition hover:border-lime-400/60 focus:outline-none focus:ring-2 focus:ring-lime-400 disabled:opacity-50">{statusBusy ? "Updating…" : selected.archivedAt ? "Restore to inbox" : "Archive thread"}</button><button type="button" onClick={() => { setDeleteTarget({ id: selected.id, updatedAt: selected.updatedAt }); setDeleteConfirmed(false); setNotice(null); }} className="min-h-10 rounded-xl border border-rose-400/35 bg-rose-500/10 px-4 text-xs font-bold text-rose-200 transition hover:bg-rose-500/20 focus:outline-none focus:ring-2 focus:ring-rose-400">Delete thread</button></div> : null}</div> : null}
    {deleteTarget ? <div role="dialog" aria-modal="true" aria-labelledby="delete-thread-title" className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 p-4"><div className="w-full max-w-md rounded-2xl border border-rose-400/25 bg-[#101923] p-5 shadow-2xl shadow-black/50"><h2 id="delete-thread-title" className="text-lg font-extrabold text-white">Permanently delete this thread?</h2><p className="mt-2 text-sm leading-6 text-slate-200">This removes the support thread, all its messages, and its notifications. This cannot be undone.</p><label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border border-white/10 bg-[#0b1118] p-3 text-sm text-slate-100"><input type="checkbox" checked={deleteConfirmed} onChange={(event) => setDeleteConfirmed(event.target.checked)} className="mt-0.5 h-4 w-4 accent-rose-500" /><span>I understand this permanently deletes the selected support thread.</span></label>{notice ? <p role="alert" className="mt-3 text-sm font-semibold text-rose-300">{notice}</p> : null}<div className="mt-5 flex justify-end gap-2"><button type="button" onClick={() => { setDeleteTarget(null); setDeleteConfirmed(false); setNotice(null); }} className="min-h-11 rounded-xl border border-white/15 px-4 text-sm font-bold text-slate-200 hover:bg-white/5 focus:outline-none focus:ring-2 focus:ring-white/40">Cancel</button><button type="button" disabled={!deleteConfirmed || deleteBusy} onClick={() => void deleteSupportThread()} className="min-h-11 rounded-xl bg-rose-600 px-4 text-sm font-extrabold text-white hover:bg-rose-500 focus:outline-none focus:ring-2 focus:ring-rose-300 disabled:cursor-not-allowed disabled:opacity-40">{deleteBusy ? "Deleting…" : "Delete permanently"}</button></div></div></div> : null}
    <div className={`grid min-h-[min(680px,calc(100dvh-10rem))] overflow-hidden rounded-[1.75rem] border border-white/10 bg-[#0b1118] shadow-2xl shadow-black/30 lg:grid-cols-[320px_minmax(0,1fr)] ${mobileChat ? "chat-mobile-open" : ""}`}>
      <aside className={`flex min-h-0 flex-col border-b border-white/10 bg-[#101923] lg:border-b-0 lg:border-r ${mobileChat ? "hidden lg:flex" : "flex"}`}>
        <div className="border-b border-white/10 bg-[#141f2a] p-4">
          <div className="mb-3 flex items-center justify-between"><div><p className="text-[11px] font-black uppercase tracking-[0.16em] text-[#facc15]">{adminMode ? "Resellers" : "Conversations"}</p><p className="mt-1 text-xs text-slate-400">{adminMode ? `${resellers.length} active stores` : "Your messages, all in one place"}</p></div><span className="rounded-full bg-lime-400/15 px-2.5 py-1 text-xs font-bold text-lime-300">{contactList.length}</span></div>
          <label className="relative block"><span className="sr-only">Search conversations</span><input aria-label="Search conversations" className="w-full rounded-xl border border-white/10 bg-[#0b1118] px-4 py-3 pl-10 text-sm text-white outline-none placeholder:text-slate-500 focus:border-lime-400 focus:ring-2 focus:ring-lime-400/20" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search conversations" /><span aria-hidden="true" className="pointer-events-none absolute left-3 top-3 text-[#facc15]">⌕</span></label>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {loading && !contactList.length ? <div className="space-y-3 p-4" aria-label="Loading conversations"><div className="h-14 animate-pulse rounded-xl bg-white/5" /><div className="h-14 animate-pulse rounded-xl bg-white/5" /><div className="h-14 animate-pulse rounded-xl bg-white/5" /></div> : adminMode ? filteredResellers.map((reseller) => { const conversation = conversations.find((item) => item.reseller?.id === reseller.id && !item.customer); const unread = conversation ? unreadByConversation[conversation.id] ?? 0 : 0; const name = reseller.storeName || `@${reseller.username}`; return <button key={reseller.id} type="button" onClick={() => selectReseller(reseller.id)} className={`flex min-h-[76px] w-full items-center gap-3 border-b border-white/[0.06] px-4 py-3 text-left transition focus:outline-none focus:ring-2 focus:ring-inset focus:ring-lime-400 ${conversation?.id === selectedId || reseller.id === selectedResellerId ? "bg-lime-400/10" : "hover:bg-white/[0.04]"}`}><span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-lime-400/15 text-xs font-black text-lime-300">{reseller.storeLogoUrl ? <img src={reseller.storeLogoUrl} alt="" className="h-full w-full object-cover" /> : initials(name)}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-white">{name}</span><span className="mt-1 block truncate text-xs text-slate-400">{conversation?.messages.at(-1)?.body ?? "Start a private conversation"}</span></span>{unread > 0 ? <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-lime-400 px-1.5 text-[10px] font-black text-slate-950">{unread}</span> : null}</button>; }) : filteredConversations.map((conversation) => { const name = displayName(conversation, adminMode, mode); const unread = unreadByConversation[conversation.id] ?? 0; const lastMessage = conversation.messages.at(-1); return <button key={conversation.id} type="button" onClick={() => void selectConversation(conversation.id)} className={`flex min-h-[82px] w-full items-center gap-3 border-b border-white/[0.06] px-4 py-3 text-left transition focus:outline-none focus:ring-2 focus:ring-inset focus:ring-lime-400 ${selected?.id === conversation.id ? "bg-lime-400/10" : "hover:bg-white/[0.04]"}`}><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-lime-400/15 text-xs font-black text-lime-300">{initials(name)}</span><span className="min-w-0 flex-1"><span className="flex items-center gap-2"><span className="min-w-0 truncate text-sm font-bold text-white">{name}</span>{unread > 0 ? <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-lime-400" aria-label="Unread" /> : null}</span><span className="mt-1 block truncate text-xs text-slate-300">{lastMessage?.body ?? "No messages yet"}</span><span className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-500"><span className="min-w-0 truncate">{conversation.customer?.normalizedPhone ?? statusLabel(conversation.status)}</span>{lastMessage ? <time className="shrink-0" dateTime={lastMessage.createdAt}>{formatTime(lastMessage.createdAt)}</time> : null}</span></span>{unread > 0 ? <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-lime-400 px-1.5 text-[10px] font-black text-slate-950">{unread}</span> : null}</button>; })}
          {!loading && !contactList.length ? <div className="px-5 py-16 text-center text-sm text-slate-400">{search ? "No matches found." : "No conversations yet."}{loadError ? <button type="button" onClick={() => void load()} className="mt-3 block w-full font-bold text-lime-300 underline underline-offset-2 focus:outline-none focus:ring-2 focus:ring-lime-400">Try again</button> : null}</div> : null}
        </div>
      </aside>
      <section className={`flex min-h-[min(680px,calc(100dvh-10rem))] min-w-0 flex-col bg-[#0b1118] ${mobileChat ? "block" : "hidden lg:flex"}`}>
        <div className="flex min-h-[73px] items-center gap-3 border-b border-white/10 bg-[#141f2a] px-4 py-3"><button type="button" onClick={() => setMobileChat(false)} className="rounded-lg p-2 text-xl text-slate-300 hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-lime-400 lg:hidden" aria-label="Back to conversations">←</button><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-lime-400/15 text-xs font-black text-lime-300">{initials(activeName)}</span><div className="min-w-0 flex-1"><p className="truncate font-bold text-white">{activeName}</p><p className="mt-1 text-xs text-lime-300">{mode === "customer" ? "Customer support" : "Private conversation"}</p></div><span className="hidden rounded-full border border-[#facc15]/20 bg-[#facc15]/10 px-3 py-1 text-[11px] font-semibold text-[#fde047] sm:inline">Secure inbox</span>{selected ? <div className="flex items-center gap-2"><span className={`hidden rounded-full px-2.5 py-1 text-[11px] font-bold sm:inline ${statusClass(selected.status)}`}>{statusLabel(selected.status)}</span><label className="sr-only" htmlFor="conversation-status">Conversation status</label><select id="conversation-status" aria-label="Conversation status" value={selected.status} disabled={statusBusy} onChange={(event) => void updateStatus(event.target.value as ChatStatus)} className="rounded-lg border border-white/10 bg-[#0b1118] px-2 py-2 text-xs text-white focus:border-lime-400 focus:outline-none"><option value="open">Open</option><option value="waiting_customer">Waiting for customer</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select></div> : null}</div>
        {mode === "customer" && activeCustomer ? <div className="mx-4 mt-4 rounded-2xl border border-white/10 bg-[#141f2a] p-4"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#facc15]">Customer report</p><p className="mt-1 text-base font-bold text-white">{activeCustomer.name || "Unnamed customer"}</p><p className="mt-1 break-all text-sm font-medium text-slate-300">Phone: <span className="text-white">{activeCustomer.normalizedPhone}</span></p></div><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(selected?.status || "open")}`}>{statusLabel(selected?.status || "open")}</span></div><p className="mt-3 border-t border-white/10 pt-3 text-sm leading-6 text-slate-200">{selected?.messages[0]?.body || "No report text yet."}</p></div> : null}
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:p-6" aria-live="polite">{selected?.messages.map((message) => { const incoming = isIncoming(message.sender.role, adminMode, staffReplies); return <div key={message.id} className={`flex ${incoming ? "justify-start" : "justify-end"}`}><div className={`max-w-[92%] break-words rounded-2xl px-4 py-3 shadow-sm sm:max-w-[70%] ${incoming ? "rounded-tl-md border border-white/10 bg-[#18232e] text-white" : "rounded-tr-md bg-lime-400 text-slate-950"}`}><p className={`text-[10px] font-bold uppercase tracking-wide ${incoming ? "text-[#fde047]" : "text-emerald-950/70"}`}>{roleLabel(message.sender.role)}</p><p className="mt-1 whitespace-pre-wrap text-sm leading-6">{message.body}</p><time dateTime={message.createdAt} className={`mt-1 block text-[10px] ${incoming ? "text-slate-400" : "text-emerald-950/70"}`}>{formatTime(message.createdAt)}</time></div></div>; })}<div ref={messagesEndRef} />{selected && !selected.messages.length ? <p className="mx-auto max-w-md rounded-2xl border border-white/10 bg-[#141f2a] px-5 py-8 text-center text-sm font-semibold text-white">No messages yet. Start a conversation.</p> : null}{!selected && !selectedReseller ? <p className="mx-auto max-w-md rounded-2xl border border-white/10 bg-[#141f2a] px-5 py-8 text-center text-sm font-semibold text-white">{adminMode ? "Select a reseller to start chatting." : "Select a conversation to start chatting."}</p> : null}</div>
        <div className="border-t border-white/10 bg-[#141f2a] p-3 sm:p-4">{allowNew && !selected && (selectedReseller || !adminMode) ? <label className="mb-2 block"><span className="sr-only">Subject, optional</span><input className="w-full rounded-xl border border-white/10 bg-[#0b1118] px-4 py-2.5 text-sm text-white outline-none placeholder:text-slate-500 focus:border-lime-400 focus:ring-2 focus:ring-lime-400/20" value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="Subject (optional)" maxLength={100} /></label> : null}<div className="flex items-end gap-2"><label className="sr-only" htmlFor="chat-message">Message</label><textarea id="chat-message" className="min-h-11 flex-1 resize-none rounded-xl border border-white/10 bg-[#0b1118] px-4 py-2.5 text-sm text-white outline-none placeholder:text-slate-500 focus:border-lime-400 focus:ring-2 focus:ring-lime-400/20" value={text} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void send(); } }} placeholder={mode === "customer" && !selected ? "Select a conversation to reply" : adminMode && !selected && !selectedReseller ? "Select a reseller to start chatting" : "Type a message…"} maxLength={2000} disabled={(mode === "customer" && !selected) || (adminMode && !selected && !selectedReseller)} /><button type="button" aria-label="Send message" className="min-h-11 rounded-xl bg-lime-400 px-4 py-2.5 text-sm font-extrabold text-slate-950 shadow-sm transition hover:bg-lime-300 focus:outline-none focus:ring-2 focus:ring-lime-300 focus:ring-offset-2 focus:ring-offset-[#141f2a] disabled:cursor-not-allowed disabled:opacity-50" disabled={busy || !text.trim() || (mode === "customer" && !selected) || (adminMode && !selected && !selectedReseller)} onClick={() => void send()}>{busy ? "Sending…" : "Send"}</button></div>{notice ? <p role="alert" className="mt-2 text-xs font-semibold text-rose-300">{notice}</p> : null}<p className="mt-2 text-[10px] text-slate-500">Enter to send · Shift + Enter for a new line</p></div>
      </section>
    </div>
  </div>;
}
