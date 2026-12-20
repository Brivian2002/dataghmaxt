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
    } else if (!quiet) {
      setNotice(data.error ?? "Could not load messages");
    }
  }, [adminMode, mode, selectedId]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    const timer = window.setInterval(() => { void load(true); }, 15000);
    return () => window.clearInterval(timer);
  }, [load]);

  const selected = useMemo(() => conversations.find((conversation) => conversation.id === selectedId) ?? null, [conversations, selectedId]);
  const selectedReseller = useMemo(() => resellers.find((reseller) => reseller.id === selectedResellerId) ?? null, [resellers, selectedResellerId]);
  const filteredConversations = useMemo(() => conversations.filter((conversation) => {
    const haystack = `${displayName(conversation, adminMode)} ${conversation.subject} ${conversation.messages.at(-1)?.body ?? ""}`.toLowerCase();
    return haystack.includes(search.trim().toLowerCase());
  }), [adminMode, conversations, search]);
  const filteredResellers = useMemo(() => resellers.filter((reseller) => `${reseller.storeName ?? ""} ${reseller.username}`.toLowerCase().includes(search.trim().toLowerCase())), [resellers, search]);
  const activeName = selected ? displayName(selected, adminMode) : selectedReseller ? selectedReseller.storeName || `@${selectedReseller.username}` : adminMode ? "Select a reseller" : "DataGHmart Admin";

  async function selectConversation(id: string) {
    setSelectedId(id);
    setSelectedResellerId(null);
    setMobileChat(true);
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
    <div className={`grid min-h-[620px] overflow-hidden rounded-2xl border border-white/10 bg-[#0d1b33] lg:grid-cols-[320px_1fr] ${mobileChat ? "chat-mobile-open" : ""}`}>
      <aside className={`border-b border-white/10 lg:border-b-0 lg:border-r ${mobileChat ? "hidden lg:block" : "block"}`}>
        <div className="border-b border-white/10 p-4"><div className="mb-3 flex items-center justify-between"><div><p className="text-xs font-black uppercase tracking-wider text-slate-400">{adminMode ? "Resellers" : "Conversations"}</p><p className="mt-1 text-xs text-slate-500">{adminMode ? `${resellers.length} active stores` : "Your private messages"}</p></div><span className="chip bg-white/10 text-slate-300">{contactList.length}</span></div><label className="relative block"><span className="sr-only">Search conversations</span><input className="input-dark w-full pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={adminMode ? "Search resellers…" : "Search conversations…"} /><span className="pointer-events-none absolute left-3 top-2.5 text-slate-500">⌕</span></label></div>
        <div className="max-h-[520px] overflow-y-auto">
          {adminMode ? filteredResellers.map((reseller) => { const conversation = conversations.find((item) => item.reseller?.id === reseller.id && !item.customer); const unread = conversation ? unreadByConversation[conversation.id] ?? 0 : 0; const name = reseller.storeName || `@${reseller.username}`; return <button key={reseller.id} type="button" onClick={() => selectReseller(reseller.id)} className={`flex w-full items-center gap-3 border-b border-white/5 px-4 py-3 text-left transition ${(conversation?.id === selectedId || reseller.id === selectedResellerId) ? "bg-brand-gold/15" : "hover:bg-white/5"}`}><span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-gold/20 text-xs font-black text-brand-goldLight">{reseller.storeLogoUrl ? <img src={reseller.storeLogoUrl} alt="" className="h-full w-full object-cover" /> : initials(name)}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-white">{name}</span><span className="mt-1 block truncate text-xs text-slate-500">{conversation?.messages.at(-1)?.body ?? "Start a private conversation"}</span></span>{unread > 0 ? <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-gold px-1.5 text-[10px] font-black text-brand-navy">{unread > 9 ? "9+" : unread}</span> : null}</button>; }) : filteredConversations.map((conversation) => { const name = displayName(conversation, adminMode); const unread = unreadByConversation[conversation.id] ?? 0; return <button key={conversation.id} type="button" onClick={() => void selectConversation(conversation.id)} className={`flex w-full items-center gap-3 border-b border-white/5 px-4 py-3 text-left transition ${selected?.id === conversation.id ? "bg-brand-gold/15" : "hover:bg-white/5"}`}><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-gold/20 text-xs font-black text-brand-goldLight">{initials(name)}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-white">{name}</span><span className="mt-1 block truncate text-xs text-slate-500">{conversation.messages.at(-1)?.body ?? "No messages yet"}</span></span>{unread > 0 ? <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-brand-gold px-1.5 text-[10px] font-black text-brand-navy">{unread > 9 ? "9+" : unread}</span> : null}</button>; })}
          {!contactList.length ? <p className="px-4 py-12 text-center text-xs text-slate-500">{search ? "No matches found." : "No conversations yet."}</p> : null}
        </div>
      </aside>
      <section className={`flex min-h-[620px] flex-col ${mobileChat ? "block" : "hidden lg:flex"}`}>
        <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3"><button type="button" onClick={() => setMobileChat(false)} className="rounded-lg px-2 py-1 text-lg text-slate-400 hover:bg-white/10 lg:hidden" aria-label="Back to conversations">←</button><span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-gold/20 text-xs font-black text-brand-goldLight">{initials(activeName)}</span><div className="min-w-0"><p className="truncate font-bold text-white">{activeName}</p><p className="mt-1 text-xs text-slate-500">{mode === "customer" ? "Customer support" : "Private conversation"}</p></div></div>
        <div className="flex-1 space-y-3 overflow-y-auto p-4">{selected?.messages.map((message) => <div key={message.id} className={`max-w-[85%] rounded-2xl px-3 py-2.5 ${message.sender.role === "admin" || message.sender.role === "super_admin" ? "bg-brand-gold/15" : "bg-white/[0.06]"}`}><p className="text-xs font-bold text-brand-goldLight">{message.sender.role === "reseller" ? "Reseller" : message.sender.role === "customer" ? "Customer" : "Admin"}</p><p className="mt-1 whitespace-pre-wrap text-sm text-slate-200">{message.body}</p><p className="mt-1 text-[10px] text-slate-500">{new Date(message.createdAt).toLocaleString()}</p></div>)}{!selected?.messages.length ? <p className="py-16 text-center text-sm text-slate-500">Send a message to begin.</p> : null}{!selected && !selectedReseller ? <p className="py-16 text-center text-sm text-slate-500">Choose a contact to open a conversation.</p> : null}</div>
        <div className="border-t border-white/10 p-4">{allowNew && !selected && (selectedReseller || !adminMode) ? <input className="input-dark mb-2 w-full" value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="Subject (optional)" maxLength={100} /> : null}<div className="flex gap-2"><textarea className="input-dark min-h-11 flex-1 resize-none" value={text} onChange={(event) => setText(event.target.value)} placeholder={adminMode && !selected && !selectedReseller ? "Select a reseller first" : "Write a message…"} maxLength={2000} disabled={adminMode && !selected && !selectedReseller} /><button className="btn-gold self-end" disabled={busy || !text.trim() || (adminMode && !selected && !selectedReseller)} onClick={() => void send()}>{busy ? "Sending…" : "Send"}</button></div>{notice ? <p className="mt-2 text-xs text-rose-300">{notice}</p> : null}</div>
      </section>
    </div>
  </div>;
}
