"use client";

import { useState } from "react";

export function BlogFollowForm({ scope, storeName }: { scope: string; storeName: string }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage(""); setError(false);
    try {
      const response = await fetch("/api/blog-follow", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, scope, website: (event.currentTarget.elements.namedItem("website") as HTMLInputElement | null)?.value ?? "" }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not follow the journal.");
      setMessage("You’re on the journal’s follower list. Thanks for joining us."); setEmail("");
    } catch (caught) { setError(true); setMessage(caught instanceof Error ? caught.message : "Could not follow the journal."); }
    finally { setBusy(false); }
  }
  return <section className="mt-12 overflow-hidden rounded-3xl bg-brand-navy p-6 text-white shadow-card sm:p-9">
    <div className="grid gap-6 md:grid-cols-[1fr_auto] md:items-center">
      <div><p className="text-xs font-black uppercase tracking-[0.18em] text-brand-goldLight">Follow the journal</p><h2 className="mt-2 font-serif text-2xl font-bold sm:text-3xl">Notes worth coming back to.</h2><p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-300">Add your email to the {storeName} journal follower list.</p></div>
      <form onSubmit={submit} className="w-full max-w-md">
        <label htmlFor={`follow-email-${scope}`} className="sr-only">Your email address</label>
        <div className="flex flex-col gap-2 sm:flex-row"><input id={`follow-email-${scope}`} type="email" required maxLength={254} autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" className="min-w-0 flex-1 rounded-xl border border-white/20 bg-white px-4 py-3 text-sm text-brand-navy outline-none placeholder:text-slate-400 focus:border-brand-gold" /><button type="submit" disabled={busy} className="btn-gold shrink-0">{busy ? "Saving…" : "Follow"}</button></div>
        <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute -left-[9999px] h-px w-px opacity-0" />
        {message ? <p role="status" className={`mt-2 text-xs ${error ? "text-rose-200" : "text-emerald-200"}`}>{message}</p> : <p className="mt-2 text-[11px] text-slate-400">Your address is saved to the follower list; automatic update emails are not enabled yet.</p>}
      </form>
    </div>
  </section>;
}
