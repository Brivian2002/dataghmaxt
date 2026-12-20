"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type Message = { id: string; body: string; createdAt: string; sender: { email: string; role: string } };
type Conversation = {
  id: string;
  subject: string;
  status: string;
  updatedAt: string;
  messages: Message[];
  reseller?: { id: string; storeName: string | null; username: string; userId: string; storeLogoUrl: string | null } | null;
  customer?: { name: string | null; normalizedPhone: string; userId: string | null } | null;
};
type ResellerContact = { id: string; storeName: string | null; username: string; storeLogoUrl?: string | null; status: string };
type Props = { title: string; subtitle: string; allowNew?: boolean; adminMode?: boolean; mode?: "private" | "customer"; storeSlug?: string };

function initials(label: string) {
  return label.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "?";
}

function displayName(conversation: Conversation, adminMode: boolean) {
  if (adminMode && conversation.reseller) return conversation.reseller.storeName || `@${conversation.reseller.username}`;
  if (!adminMode && !conversation.customer) return "DataGHmart Admin";
  if (conversation.customer) return conversation.customer.name || conversation.customer.normalizedPhone;
  return conversation.subject;
}

function roleLabel(role: string) {
  if (role === "customer") return "Customer";
  if (role === "reseller") return "Reseller";
  return "Admin";
}

function isIncoming(role: string) {
  return role === "customer" || role === "reseller";
}

export function ChatInbox({ title, subtitle, allowNew = true, adminMode = false, mode = "private", storeSlug }: Props) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [resellers, setResellers] = useState<ResellerContact[]>([]);
  const [unreadByConversation, setUnreadByConversation] = useState<Record<string, number>>({});
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedResellerId, setSelectedResellerId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [subject, setSubject] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [mobileChat, setMobileChat] = useState(false);

  const load = useCallback(async (quiet = false) => {
    const response = await fetch(`/api/messages?mode=${mode}`, { cache: "no-store" });
    const data = await response.json();
    if (response.ok) {
      setConversations(data.conversations ?? []);
      setUnreadByConversation(data.unreadByConversation ?? {});
      if (adminMode) {
        const resellerResponse = await fetch("/api/admin/resellers", { cache: "no-store" });
        const resellerData = await resellerResponse.json();
        if (resellerResponse.ok) setResellers((resellerData.resellers ?? []).filter((reseller: ResellerContact) => reseller.status === "active"));
      }
      if (!selectedId && data.conversations?.[0]) setSelectedId(data.conversations[0].id);
    } else if (!quiet) setNotice(data.error ?? "Could not load messages");
  }, [adminMode, mode, selectedId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const timer = window.setInterval(() => { void load(true); }, 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  const selected = useMemo(() => conversations.find((conversation) => conversation.id === selectedId) ?? null, [conversations, selectedId]);
  const selectedReseller = useMemo(() => resellers.find((reseller) => reseller.id === selectedResellerId) ?? null, [resellers, selectedResellerId]);
  const filteredConversations = useMemo(() => conversations.filter((conversation) => {
    const haystack = `${displayName(conversation, adminMode)} ${conversation.subject} ${conversation.customer?.normalizedPhone ?? ""} ${conversation.messages.at(-1)?.body ?? ""}`.toLowerCase();
    return haystack.includes(search.trim().toLowerCase());
  }), [adminMode, conversations, search]);
  const filteredResellers = useMemo(() => resellers.filter((reseller) => `${reseller.storeName ?? ""} ${reseller.username}`.toLowerCase().includes(search.trim().toLowerCase())), [resellers, search]);
  const activeName = selected ? displayName(selected, adminMode) : selectedReseller ? selectedReseller.storeName || `@${selectedReseller.username}` : adminMode ? "Select a reseller" : "DataGHmart Admin";
  const activeCustomer = selected?.customer ?? null;

  async function selectConversation(id: string) {
    setSelectedId(id); setSelectedResellerId(null); setMobileChat(true);
    await fetch("/api/notifications", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId: id }) });
    setUnreadByConversation((current) => ({ ...current, [id]: 0 }));
  }

  function selectReseller(id: string) {
    const existing = conversations.find((conversation) => conversation.reseller?.id === id && !conversation.customer);
    if (existing) void selectConversation(existing.id);
    else { setSelectedId(null); setSelectedResellerId(id); setMobileChat(true); setNotice(null); }
  }

  async function send() {
    if (!text.trim() || busy || (adminMode && !selected && !selectedReseller)) return;
    setBusy(true); setNotice(null);
    try {
      const response = await fetch("/api/messages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId: selected?.id, resellerId: selectedReseller?.id, resellerUsername: storeSlug, body: text, subject: subject || undefined }) });
      const data = await response.json();
      if (!response.ok) { setNotice(data.error ?? "Could not send message"); return; }
      setText(""); setSubject(""); setSelectedId(data.conversationId); setSelectedResellerId(null); await load();
    } finally { setBusy(false); }
  }

  const contactList = adminMode ? filteredResellers : filteredConversations;

  return <div className="space-y-5">
    <div><h1 className="text-2xl font-extrabold text-white">{title}</h1><p className="mt-1 text-sm text-slate-400">{subtitle}</p></div>
    <div className={`grid min-h-[640px] overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl shadow-slate-950/20 lg:grid-cols-[320px_1fr] ${mobileChat ? "chat-mobile-open" : ""}`}>
      <aside className={`border-b border-slate-200 bg-white lg:border-b-0 lg:border-r ${mobileChat ? "hidden lg:block" : "block"}`}>
        <div className="border-b border-slate-200 bg-slate-50/80 p-4">
          <div className="mb-3 flex items-center justify-between"><div><p className="text-xs font-black uppercase tracking-wider text-slate-500">{adminMode ? "Resellers" : "Conversations"}</p><p className="mt-1 text-xs text-slate-400">{adminMode ? `${resellers.length} active stores` : "Messages grouped by contact"}</p></div><span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-700">{contactList.length}</span></div>
          <label className="relative block"><span className="sr-only">Search conversations</span><input className="w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 pl-9 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={adminMode ? "Search resellers…" : "Search conversations…"} /><span className="pointer-events-none absolute left-3 top-2.5 text-slate-400">⌕</span></label>
        </div>
        <div className="max-h-[540px] overflow-y-auto">
          {adminMode ? filteredResellers.map((reseller) => { const conversation = conversations.find((item) => item.reseller?.id === reseller.id && !item.customer); const unread = conversation ? unreadByConversation[conversation.id] ?? 0 : 0; const name = reseller.storeName || `@${reseller.username}`; return <button key={reseller.id} type="button" onClick={() => selectReseller(reseller.id)} className={`flex w-full items-center gap-3 border-b border-slate-100 px-4 py-3 text-left transition ${conversation?.id === selectedId || reseller.id === selectedResellerId ? "bg-emerald-50" : "hover:bg-slate-50"}`}><span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-emerald-100 text-xs font-black text-emerald-700">{reseller.storeLogoUrl ? <img src={reseller.storeLogoUrl} alt="" className="h-full w-full object-cover" /> : initials(name)}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-slate-900">{name}</span><span className="mt-1 block truncate text-xs text-slate-500">{conversation?.messages.at(-1)?.body ?? "Start a private conversation"}</span></span>{unread > 0 ? <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-500 px-1.5 text-[10px] font-black text-white">{unread}</span> : null}</button>; }) : filteredConversations.map((conversation) => { const name = displayName(conversation, adminMode); const unread = unreadByConversation[conversation.id] ?? 0; return <button key={conversation.id} type="button" onClick={() => void selectConversation(conversation.id)} className={`flex w-full items-center gap-3 border-b border-slate-100 px-4 py-3 text-left transition ${selected?.id === conversation.id ? "bg-emerald-50" : "hover:bg-slate-50"}`}><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-xs font-black text-emerald-700">{initials(name)}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-slate-900">{name}</span><span className="mt-1 block truncate text-xs text-slate-500">{conversation.customer ? conversation.customer.normalizedPhone : conversation.messages.at(-1)?.body ?? "No messages yet"}</span></span>{unread > 0 ? <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-500 px-1.5 text-[10px] font-black text-white">{unread}</span> : null}</button>; })}
          {!contactList.length ? <p className="px-4 py-12 text-center text-xs text-slate-400">{search ? "No matches found." : "No conversations yet."}</p> : null}
        </div>
      </aside>
      <section className={`flex min-h-[640px] flex-col bg-[#f0fdf4] ${mobileChat ? "block" : "hidden lg:flex"}`}>
        <div className="flex items-center gap-3 border-b border-emerald-100 bg-white px-4 py-3"><button type="button" onClick={() => setMobileChat(false)} className="rounded-lg px-2 py-1 text-lg text-slate-500 hover:bg-slate-100 lg:hidden" aria-label="Back to conversations">←</button><span className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-100 text-xs font-black text-emerald-700">{initials(activeName)}</span><div className="min-w-0 flex-1"><p className="truncate font-bold text-slate-900">{activeName}</p><p className="mt-1 text-xs text-emerald-700">{mode === "customer" ? "Customer support" : "Private conversation"}</p></div><span className="hidden rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-700 sm:inline">Secure inbox</span></div>
        {mode === "customer" && activeCustomer ? <div className="mx-4 mt-4 rounded-2xl border border-emerald-100 bg-white p-4 shadow-sm"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[10px] font-black uppercase tracking-[0.16em] text-emerald-600">Customer report</p><p className="mt-1 text-base font-bold text-slate-900">{activeCustomer.name || "Unnamed customer"}</p><p className="mt-1 text-sm font-medium text-slate-600">WhatsApp: <span className="text-slate-900">{activeCustomer.normalizedPhone}</span></p></div><span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-700">{selected?.status || "open"}</span></div><p className="mt-3 border-t border-slate-100 pt-3 text-sm text-slate-700">{selected?.messages[0]?.body || "No report text yet."}</p></div> : null}
        <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-6">{selected?.messages.map((message) => <div key={message.id} className={`flex ${isIncoming(message.sender.role) ? "justify-start" : "justify-end"}`}><div className={`max-w-[88%] rounded-2xl px-4 py-3 shadow-sm sm:max-w-[70%] ${isIncoming(message.sender.role) ? "rounded-tl-md bg-white text-slate-800" : "rounded-tr-md bg-emerald-500 text-white"}`}><p className={`text-[10px] font-bold uppercase tracking-wide ${isIncoming(message.sender.role) ? "text-emerald-700" : "text-emerald-50"}`}>{roleLabel(message.sender.role)}</p><p className="mt-1 whitespace-pre-wrap text-sm leading-6">{message.body}</p><p className={`mt-1 text-[10px] ${isIncoming(message.sender.role) ? "text-slate-400" : "text-emerald-100"}`}>{new Date(message.createdAt).toLocaleString()}</p></div></div>)}{!selected?.messages.length ? <p className="py-16 text-center text-sm text-slate-500">Send a message to begin.</p> : null}{!selected && !selectedReseller ? <p className="py-16 text-center text-sm text-slate-500">Choose a contact to open a conversation.</p> : null}</div>
        <div className="border-t border-emerald-100 bg-white p-3 sm:p-4">{allowNew && !selected && (selectedReseller || !adminMode) ? <input className="mb-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="Subject (optional)" maxLength={100} /> : null}<div className="flex items-end gap-2"><textarea className="min-h-11 flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" value={text} onChange={(event) => setText(event.target.value)} placeholder={adminMode && !selected && !selectedReseller ? "Select a reseller first" : "Write a message…"} maxLength={2000} disabled={adminMode && !selected && !selectedReseller} /><button className="rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-50" disabled={busy || !text.trim() || (adminMode && !selected && !selectedReseller)} onClick={() => void send()}>{busy ? "Sending…" : "Send"}</button></div>{notice ? <p className="mt-2 text-xs text-rose-600">{notice}</p> : null}</div>
      </section>
    </div>
  </div>;
}
