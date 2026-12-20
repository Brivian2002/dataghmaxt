"use client";

import { useEffect, useMemo, useState } from "react";

type Message = { id: string; body: string; createdAt: string; sender: { email: string; role: string } };
type Conversation = { id: string; subject: string; status: string; updatedAt: string; messages: Message[]; reseller?: { storeName: string | null; username: string; userId: string } | null; customer?: { name: string | null; normalizedPhone: string; userId: string | null } | null };

export function ChatInbox({ title, subtitle, allowNew = true }: { title: string; subtitle: string; allowNew?: boolean }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [subject, setSubject] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const selected = useMemo(() => conversations.find((conversation) => conversation.id === selectedId) ?? conversations[0], [conversations, selectedId]);

  async function load() {
    const response = await fetch("/api/messages", { cache: "no-store" });
    const data = await response.json();
    if (response.ok) { setConversations(data.conversations ?? []); if (!selectedId && data.conversations?.[0]) setSelectedId(data.conversations[0].id); }
  }
  useEffect(() => { void load(); }, []);
  useEffect(() => { if (selected?.id) void fetch("/api/notifications", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId: selected.id }) }); }, [selected?.id]);

  async function send() {
    if (!text.trim() || busy) return;
    setBusy(true); setNotice(null);
    try {
      const response = await fetch("/api/messages", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conversationId: selected?.id, body: text, subject: subject || undefined }) });
      const data = await response.json();
      if (!response.ok) { setNotice(data.error ?? "Could not send message"); return; }
      setText(""); setSubject(""); setSelectedId(data.conversationId); await load();
    } finally { setBusy(false); }
  }

  return <div className="space-y-5">
    <div><h1 className="text-2xl font-extrabold text-white">{title}</h1><p className="mt-1 text-sm text-slate-400">{subtitle}</p></div>
    <div className="grid min-h-[560px] overflow-hidden rounded-2xl border border-white/10 bg-[#0d1b33] lg:grid-cols-[280px_1fr]">
      <aside className="border-b border-white/10 lg:border-b-0 lg:border-r"><div className="flex items-center justify-between border-b border-white/10 px-4 py-3"><p className="text-xs font-black uppercase tracking-wider text-slate-400">Conversations</p><span className="chip bg-white/10 text-slate-300">{conversations.length}</span></div><div className="max-h-64 overflow-y-auto lg:max-h-[500px]">{conversations.map((conversation) => <button key={conversation.id} type="button" onClick={() => setSelectedId(conversation.id)} className={`block w-full border-b border-white/5 px-4 py-3 text-left transition ${selected?.id === conversation.id ? "bg-brand-gold/15" : "hover:bg-white/5"}`}><p className="truncate text-sm font-bold text-white">{conversation.subject}</p><p className="mt-1 truncate text-xs text-slate-500">{conversation.messages.at(-1)?.body ?? "No messages yet"}</p></button>)}{!conversations.length ? <p className="px-4 py-8 text-center text-xs text-slate-500">No conversations yet.</p> : null}</div></aside>
      <section className="flex min-h-[500px] flex-col"><div className="border-b border-white/10 px-4 py-3"><p className="font-bold text-white">{selected?.subject ?? "Start a conversation"}</p><p className="mt-1 text-xs text-slate-500">Private support messages</p></div><div className="flex-1 space-y-3 overflow-y-auto p-4">{selected?.messages.map((message) => <div key={message.id} className="max-w-[85%] rounded-2xl bg-white/[0.06] px-3 py-2.5"><p className="text-xs font-bold text-brand-goldLight">{message.sender.role === "reseller" ? "Reseller" : message.sender.role === "customer" ? "Customer" : "Admin"}</p><p className="mt-1 whitespace-pre-wrap text-sm text-slate-200">{message.body}</p><p className="mt-1 text-[10px] text-slate-500">{new Date(message.createdAt).toLocaleString()}</p></div>)}{!selected?.messages.length ? <p className="py-16 text-center text-sm text-slate-500">Send a message to begin.</p> : null}</div><div className="border-t border-white/10 p-4">{allowNew && !selected ? <input className="input-dark mb-2 w-full" value={subject} onChange={(event) => setSubject(event.target.value)} placeholder="Subject (optional)" maxLength={100} /> : null}<div className="flex gap-2"><textarea className="input-dark min-h-11 flex-1 resize-none" value={text} onChange={(event) => setText(event.target.value)} placeholder="Write a message…" maxLength={2000} /><button className="btn-gold self-end" disabled={busy || !text.trim()} onClick={() => void send()}>{busy ? "Sending…" : "Send"}</button></div>{notice ? <p className="mt-2 text-xs text-rose-300">{notice}</p> : null}</div></section>
    </div>
  </div>;
}
