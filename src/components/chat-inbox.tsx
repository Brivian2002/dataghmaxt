"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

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

function isIncoming(role: string, adminMode: boolean) {
  return adminMode ? role !== "admin" : role !== "reseller";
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
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [mobileChat, setMobileChat] = useState(false);
  const polling = useRef(false);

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
    let active = true;
    const refresh = async () => {
      if (!active || document.visibilityState !== "visible" || polling.current) return;
      polling.current = true;
      try { await load(true); } finally { polling.current = false; }
    };
    const timer = window.setInterval(() => { void refresh(); }, 5000);
    document.addEventListener("visibilitychange", refresh);
    return () => { active = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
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
  const contactList = adminMode ? filteredResellers : filteredConversations;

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

  async function deleteConversation() {
    if (!selected || deleting) return;
    if (!window.confirm("Delete this chat? All messages in this conversation will be removed.")) return;
    setDeleting(true); setNotice(null);
    try {
      const response = await fetch(`/api/messages?conversationId=${encodeURIComponent(selected.id)}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) { setNotice(data.error ?? "Could not delete chat"); return; }
      setSelectedId(null); setMobileChat(false); await load();
    } catch {
      setNotice("Chat could not be deleted. Check your connection and try again.");
    } finally { setDeleting(false); }
  }

  return <div className="space-y-5">
    <div><h1 className="text-2xl font-extrabold text-white">{title}</h1><p className="mt-1 text-sm text-slate-300">{subtitle}</p></div>
    <div className={`grid min-h-[640px] overflow-hidden rounded-3xl border border-white/10 bg-[#0b1118] shadow-2xl shadow-black/40 lg:grid-cols-[320px_1fr] ${mobileChat ? "chat-mobile-open" : ""}`}>
      <aside className={`border-b border-white/10 bg-[#101923] lg:border-b-0 lg:border-r ${mobileChat ? "hidden lg:block" : "block"}`}>
        <div className="border-b border-white/10 bg-[#141f2a] p-4">
          <div className="mb-3 flex items-center justify-between"><div><p className="text-xs font-black uppercase tracking-wider text-[#facc15]">{adminMode ? "Resellers" : "Conversations"}</p><p className="mt-1 text-xs text-slate-400">{adminMode ? `${resellers.length} active stores` : "Messages grouped by contact"}</p></div><span className="rounded-full bg-lime-400/15 px-2.5 py-1 text-xs font-bold text-lime-300">{contactList.length}</span></div>
          <label className="relative block"><span className="sr-only">Search conversations</span><input className="w-full rounded-xl border border-white/10 bg-[#0b1118] px-4 py-2.5 pl-9 text-sm text-white outline-none placeholder:text-slate-500 focus:border-lime-400 focus:ring-2 focus:ring-lime-400/20" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search conversations..." /><span className="pointer-events-none absolute left-3 top-2.5 text-[#facc15]">⌕</span></label>
        </div>
        <div className="max-h-[540px] overflow-y-auto">
          {adminMode ? filteredResellers.map((reseller) => { const conversation = conversations.find((item) => item.reseller?.id === reseller.id && !item.customer); const unread = conversation ? unreadByConversation[conversation.id] ?? 0 : 0; const name = reseller.storeName || `@${reseller.username}`; return <button key={reseller.id} type="button" onClick={() => selectReseller(reseller.id)} className={`flex w-full items-center gap-3 border-b border-white/[0.06] px-4 py-3 text-left transition ${conversation?.id === selectedId || reseller.id === selectedResellerId ? "bg-lime-400/10" : "hover:bg-white/[0.04]"}`}><span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-lime-400/15 text-xs font-black text-lime-300">{reseller.storeLogoUrl ? <img src={reseller.storeLogoUrl} alt="" className="h-full w-full object-cover" /> : initials(name)}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-white">{name}</span><span className="mt-1 block truncate text-xs text-slate-400">{conversation?.messages.at(-1)?.body ?? "Start a private conversation"}</span></span>{unread > 0 ? <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-lime-400 px-1.5 text-[10px] font-black text-slate-950">{unread}</span> : null}</button>; }) : filteredConversations.map((conversation) => { const name = displayName(conversation, adminMode); const unread = unreadByConversation[conversation.id] ?? 0; const lastMessage = conversation.messages.at(-1); return <button key={conversation.id} type="button" onClick={() => void selectConversation(conversation.id)} className={`flex w-full items-center gap-3 border-b border-white/[0.06] px-4 py-3 text-left transition ${selected?.id === conversation.id ? "bg-lime-400/10" : "hover:bg-white/[0.04]"}`}><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-lime-400/15 text-xs font-black text-lime-300">{initials(name)}</span><span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-white">{name}</span><span className="mt-1 block truncate text-xs text-slate-300">{lastMessage?.body ?? "No messages yet"}</span><span className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-500"><span className="truncate">{conversation.customer?.normalizedPhone ?? ""}</span>{lastMessage ? <time dateTime={lastMessage.createdAt}>{new Date(lastMessage.createdAt).toLocaleString()}</time> : <span>Start a conversation</span>}</span></span>{unread > 0 ? <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-lime-400 px-1.5 text-[10px] font-black text-slate-950">{unread}</span> : null}</button>; })}
          {!contactList.length ? <p className="px-4 py-12 text-center text-xs text-slate-400">{search ? "No matches found." : "No conversations yet."}</p> : null}
        </div>
      </aside>
      <section className={`flex min-h-[640px] flex-col bg-[#0b1118] ${mobileChat ? "block" : "hidden lg:flex"}`}>
        <div className="flex items-center gap-3 border-b border-white/10 bg-[#141f2a] px-4 py-3"><button type="button" onClick={() => setMobileChat(false)} className="rounded-lg px-2 py-1 text-lg text-slate-300 hover:bg-white/10 lg:hidden" aria-label="Back to conversations">←</button><span className="flex h-11 w-11 items-center justify-center rounded-full bg-lime-400/15 text-xs font-black text-lime-300">{initials(activeName)}</span><div className="min-w-0 flex-1"><p className="truncate font-bold text-white">{activeName}</p><p className="mt-1 text-xs text-lime-300">{mode === "customer" ? "Customer support" : "Private conversation"}</p></div><span className="hidden rounded-full border border-[#facc15]/20 bg-[#facc15]/10 px-3 py-1 text-[11px] font-semibold text-[#fde047] sm:inline">Secure inbox</span>{selected ? <button type="button" onClick={() => void deleteConversation()} disabled={deleting} className="rounded-lg border border-rose-400/30 px-3 py-2 text-xs font-bold text-rose-300 transition hover:bg-rose-400/10 disabled:cursor-not-allowed disabled:opacity-50" aria-label="Delete this chat">{deleting ? "Deleting…" : "Delete chat"}</button> : null}</div>
        {mode === "customer" && activeCustomer ? <div className="mx-4 mt-4 rounded-2xl border border-white/10 bg-[#141f2a] p-4 shadow-sm"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#facc15]">Customer report</p><p className="mt-1 text-base font-bold text-white">{activeCustomer.name || "Unnamed customer"}</p><p className="mt-1 text-sm font-medium text-slate-300">WhatsApp: <span className="text-white">{activeCustomer.normalizedPhone}</span></p></div><span className="rounded-full bg-lime-400/15 px-2.5 py-1 text-xs font-semibold text-lime-300">{selected?.status || "open"}</span></div><p className="mt-3 border-t border-white/10 pt-3 text-sm text-slate-200">{selected?.messages[0]?.body || "No report text yet."}</p></div> : null}
        <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-6">{selected?.messages.map((message) => { const incoming = isIncoming(message.sender.role, adminMode); return <div key={message.id} className={`flex ${incoming ? "justify-start" : "justify-end"}`}><div className={`max-w-[88%] rounded-2xl px-4 py-3 shadow-sm sm:max-w-[70%] ${incoming ? "rounded-tl-md border border-white/10 bg-[#18232e] text-white" : "rounded-tr-md bg-lime-400 text-slate-950"}`}><p className={`text-[10px] font-bold uppercase tracking-wide ${incoming ? "text-[#fde047]" : "text-emerald-950/70"}`}>{roleLabel(message.sender.role)}</p><p className="mt-1 whitespace-pre-wrap text-sm leading-6">{message.body}</p><p className={`mt-1 text-[10px] ${incoming ? "text-slate-400" : "text-emerald-950/70"}`}>{new Date(message.createdAt).toLocaleString()}</p></div></div>; })}{selected && !selected.messages.length ? <p className="py-16 text-center text-sm text-slate-300">No messages yet. Start a conversation.</p> : null}{!selected && !selectedReseller ? <p className="px-5 py-16 text-center text-sm text-slate-300">{adminMode ? "Select a reseller to start chatting." : "Select a conversation to start chatting."}</p> : null}</div>
        <div className="border-t border-white/10 bg-[#141f2a] p-3 sm:p-4">{allowNew && !selected && (selectedReseller || !adminMode) ? <input className="mb-2 w-full rounded-xl border border-white/10 bg-[#0b1118] px-4 py-2.5 text-sm text-white outline-none placeholder:text-slate-500 focus:border-lime-400 focus:ring-2 focus:ring-lime-400/20" value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="Subject (optional)" maxLength={100} /> : null}<div className="flex items-end gap-2"><textarea className="min-h-11 flex-1 resize-none rounded-xl border border-white/10 bg-[#0b1118] px-4 py-2.5 text-sm text-white outline-none placeholder:text-slate-500 focus:border-lime-400 focus:ring-2 focus:ring-lime-400/20" value={text} onChange={(event) => setText(event.target.value)} placeholder={adminMode && !selected && !selectedReseller ? "Select a reseller to start chatting." : "Type your message..."} maxLength={2000} disabled={adminMode && !selected && !selectedReseller} /><button className="rounded-xl bg-lime-400 px-4 py-2.5 text-sm font-extrabold text-slate-950 shadow-sm transition hover:bg-lime-300 disabled:cursor-not-allowed disabled:opacity-50" disabled={busy || !text.trim() || (adminMode && !selected && !selectedReseller)} onClick={() => void send()}>{busy ? "Sending…" : "Send"}</button></div>{notice ? <p className="mt-2 text-xs font-semibold text-rose-300">{notice}</p> : null}</div>
      </section>
    </div>
  </div>;
}
