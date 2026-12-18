"use client";
import { useEffect, useState } from "react";

type Reply = { id: string; message: string; displayName: string; createdAt: string };
export function CommunityReplies({ postId, storeScope }: { postId: string; storeScope: string }) {
  const [replies, setReplies] = useState<Reply[]>([]); const [message, setMessage] = useState(""); const [busy, setBusy] = useState(false);
  async function load() { const response = await fetch(`/api/community-replies?postId=${encodeURIComponent(postId)}`, { cache: "no-store" }); if (response.ok) setReplies((await response.json()).replies ?? []); }
  useEffect(() => { void load(); }, [postId]);
  async function send() { if (message.trim().length < 2) return; setBusy(true); const response = await fetch("/api/community-replies", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ postId, storeScope, message }) }); if (response.ok) { setMessage(""); await load(); } setBusy(false); }
  return <div className="border-t border-brand-line bg-brand-cloud/50 px-6 py-4"><p className="text-sm font-extrabold text-brand-navy">Community replies</p><div className="mt-3 space-y-2">{replies.map((reply) => <div key={reply.id} className="rounded-xl bg-white px-3 py-2 text-sm text-brand-muted"><span className="font-bold text-brand-navy">{reply.displayName}</span><p className="mt-1">{reply.message}</p></div>)}</div><textarea className="input mt-3 min-h-20 w-full" value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Share a helpful reply…" /><button className="btn-outline btn-sm mt-3" type="button" disabled={busy || message.trim().length < 2} onClick={() => void send()}>{busy ? "Sending…" : "Send reply"}</button></div>;
}
