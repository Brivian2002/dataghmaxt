"use client";

import { useEffect, useMemo, useState } from "react";
import { normalizeGhanaPhone } from "@/lib/phone";

type CustomerRow = { id: string; name: string | null; phone: string; lastPurchaseAt: string | null };
type CampaignLog = { id: string; createdAt: string; data: Record<string, unknown> };
type LoadData = { providerConfigured: boolean; senderId: string; customers: CustomerRow[]; campaigns: CampaignLog[] };
type SendResult = { batchId?: string | null; submittedCount?: number; recipientCount?: number; status?: string; note?: string };

function splitNumbers(value: string) {
  return value.split(/[\r\n,;]+/).map((entry) => entry.trim()).filter(Boolean);
}

function localDate(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString();
}

export function SmsCampaignManager() {
  const [data, setData] = useState<LoadData | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [pastedNumbers, setPastedNumbers] = useState("");
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [consentConfirmed, setConsentConfirmed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [lastSend, setLastSend] = useState<SendResult | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/sms/campaign", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error ?? "Could not load SMS workspace");
        return payload as LoadData;
      })
      .then((payload) => { if (active) setData(payload); })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Could not load SMS workspace"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const matchingCustomers = useMemo(() => {
    const query = search.trim().toLowerCase();
    const customers = data?.customers ?? [];
    return query ? customers.filter((customer) => `${customer.name ?? ""} ${customer.phone}`.toLowerCase().includes(query)) : customers;
  }, [data, search]);

  const parsed = useMemo(() => {
    const entries = splitNumbers(pastedNumbers);
    const valid = entries.map((entry) => ({ entry, phone: normalizeGhanaPhone(entry) }));
    const invalid = valid.filter((entry) => !entry.phone).map((entry) => entry.entry);
    const phones = new Set<string>();
    for (const customer of data?.customers ?? []) {
      if (selected.includes(customer.id)) {
        const phone = normalizeGhanaPhone(customer.phone);
        if (phone) phones.add(phone);
      }
    }
    for (const entry of valid) if (entry.phone) phones.add(entry.phone);
    return { count: phones.size, invalid, pastedCount: entries.length };
  }, [data, pastedNumbers, selected]);

  function toggleCustomer(id: string) {
    setSelected((current) => current.includes(id) ? current.filter((value) => value !== id) : current.length >= 200 ? current : [...current, id]);
  }

  function selectVisible() {
    const visibleIds = matchingCustomers.slice(0, 200).map((customer) => customer.id);
    setSelected((current) => [...new Set([...current, ...visibleIds])].slice(0, 200));
  }

  async function sendCampaign() {
    setError("");
    setNotice("");
    if (!data?.providerConfigured) return setError("SMS sending is unavailable until Hubtel credentials and an approved sender ID are configured.");
    if (!consentConfirmed) return setError("Confirm recipient consent before sending.");
    if (parsed.invalid.length) return setError("Remove or correct the invalid numbers shown below before sending.");
    if (!message.trim()) return setError("Write a message before sending.");
    if (!parsed.count) return setError("Select buyers or paste phone numbers first.");
    if (parsed.count > 200) return setError("A campaign can include up to 200 unique recipients. Split this list into smaller sends.");
    const confirmed = window.confirm(`Submit this SMS to ${parsed.count} unique recipient${parsed.count === 1 ? "" : "s"} from ${data.senderId}?\n\nHubtel charges may apply. The message cannot be recalled after submission.`);
    if (!confirmed) return;

    setSending(true);
    try {
      const response = await fetch("/api/sms/campaign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ savedCustomerIds: selected, pastedNumbers, message, consentConfirmed }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload.error) {
        const invalid = Array.isArray(payload.invalidNumbers) ? ` Invalid: ${payload.invalidNumbers.join(", ")}` : "";
        throw new Error(`${payload.error ?? "SMS request failed"}${invalid}`);
      }
      setLastSend(payload as SendResult);
      setNotice(`Hubtel accepted ${payload.submittedCount ?? parsed.count} of ${payload.recipientCount ?? parsed.count} messages for processing.`);
      setSelected([]);
      setPastedNumbers("");
      setMessage("");
      setConsentConfirmed(false);
      const refresh = await fetch("/api/sms/campaign", { cache: "no-store" });
      const refreshed = await refresh.json().catch(() => null);
      if (refresh.ok && refreshed) setData(refreshed as LoadData);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not submit SMS campaign");
    } finally {
      setSending(false);
    }
  }

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-brand-goldLight">Customer outreach</p>
        <h2 className="mt-1 text-lg font-extrabold text-white">SMS campaigns</h2>
      </div>
      <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-slate-300">
        {loading ? "Loading buyers…" : `${data?.customers.length ?? 0}${(data?.customers.length ?? 0) === 1000 ? "+" : ""} paid buyers`}
      </div>
    </div>

    {data && !data.providerConfigured ? <div role="status" className="rounded-xl border border-amber-300/20 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
      <strong className="font-bold">Sending is not set up.</strong> Add <code>HUBTEL_SMS_CLIENT_ID</code>, <code>HUBTEL_SMS_CLIENT_SECRET</code>, and an approved <code>HUBTEL_SMS_FROM</code> sender ID (max 11 characters) to the server environment.
    </div> : null}
    {error ? <div role="alert" className="rounded-xl border border-red-300/20 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</div> : null}
    {notice ? <div role="status" className="rounded-xl border border-emerald-300/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">{notice}{lastSend?.batchId ? <span className="ml-2 text-xs text-emerald-100/70">Batch {lastSend.batchId}</span> : null}</div> : null}

    <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(300px,.85fr)]">
      <section className="admin-card min-w-0 p-4 sm:p-5" aria-labelledby="sms-recipients-title">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h3 id="sms-recipients-title" className="text-sm font-extrabold text-white">Recipients</h3><p className="mt-0.5 text-xs text-slate-400">Paid buyers in your workspace or numbers you paste.</p></div>
          <span className="rounded-full bg-brand-gold/15 px-2.5 py-1 text-xs font-bold text-brand-goldLight">{parsed.count} selected</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <input className="input-dark min-w-0 flex-1" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Find a buyer or phone" aria-label="Search paid buyers" />
          <button type="button" onClick={selectVisible} className="btn-outline-dark btn-sm">Select shown</button>
          <button type="button" onClick={() => setSelected([])} className="btn-outline-dark btn-sm">Clear</button>
        </div>
        <div className="nice-scroll mt-3 max-h-64 overflow-y-auto rounded-xl border border-white/10">
          {loading ? <p className="p-4 text-sm text-slate-400">Loading recent paid buyers…</p> : matchingCustomers.length ? matchingCustomers.map((customer) => <label key={customer.id} className="flex min-w-0 cursor-pointer items-center gap-3 border-b border-white/5 px-3 py-2.5 last:border-0 hover:bg-white/[0.04]">
            <input type="checkbox" checked={selected.includes(customer.id)} onChange={() => toggleCustomer(customer.id)} disabled={!selected.includes(customer.id) && selected.length >= 200} className="h-4 w-4 shrink-0 accent-yellow-400" />
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-100">{customer.name || "Customer"}</span><span className="block truncate text-xs text-slate-400">{customer.phone}{customer.lastPurchaseAt ? ` · ${localDate(customer.lastPurchaseAt)}` : ""}</span></span>
          </label>) : <p className="p-4 text-sm text-slate-400">{data?.customers.length ? "No buyers match your search." : "No paid buyers found yet."}</p>}
        </div>
        {data && data.customers.length >= 1000 ? <p className="mt-2 text-xs text-amber-200">Showing up to 1,000 buyers. Use search or paste numbers for other contacts.</p> : null}

        <label htmlFor="sms-pasted-numbers" className="label-dark mt-4 block">Paste phone numbers</label>
        <textarea id="sms-pasted-numbers" className="input-dark min-h-24 resize-y" value={pastedNumbers} onChange={(event) => setPastedNumbers(event.target.value)} placeholder={"One number per line, or separate numbers with commas or semicolons"} />
        <p className="mt-1 text-xs text-slate-500">Ghana local numbers and +233 formats are normalized; duplicates are removed. Up to 200 unique numbers per campaign.</p>
        {parsed.invalid.length ? <p role="alert" className="mt-2 text-xs text-red-200">Check these entries: {parsed.invalid.slice(0, 6).join(", ")}{parsed.invalid.length > 6 ? ` and ${parsed.invalid.length - 6} more` : ""}</p> : null}
      </section>

      <section className="admin-card min-w-0 p-4 sm:p-5" aria-labelledby="sms-compose-title">
        <div className="flex items-start justify-between gap-3"><div><h3 id="sms-compose-title" className="text-sm font-extrabold text-white">Compose message</h3><p className="mt-0.5 text-xs text-slate-400">Short, clear messages work best.</p></div><span className="shrink-0 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-bold text-slate-300">{data?.senderId ? `From ${data.senderId}` : "Hubtel"}</span></div>
        <label htmlFor="sms-message" className="label-dark mt-4 block">Message</label>
        <textarea id="sms-message" className="input-dark min-h-36 resize-y" maxLength={160} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Write your message…" />
        <div className="mt-1 flex items-center justify-between gap-3 text-xs text-slate-500"><span>Maximum 160 characters</span><span>{message.length}/160</span></div>
        <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-amber-300/15 bg-amber-400/5 p-3 text-xs leading-5 text-amber-100/90">
          <input type="checkbox" checked={consentConfirmed} onChange={(event) => setConsentConfirmed(event.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-yellow-400" />
          <span>I confirm these recipients expect this message and have not opted out.</span>
        </label>
        <button type="button" onClick={sendCampaign} disabled={sending || loading || !data?.providerConfigured || parsed.count === 0 || parsed.count > 200 || parsed.invalid.length > 0 || !consentConfirmed || !message.trim()} className="btn-gold mt-4 w-full disabled:cursor-not-allowed">
          {sending ? "Submitting…" : `Send SMS · ${parsed.count}`}
        </button>
        <p className="mt-2 text-center text-[11px] leading-4 text-slate-500">A final confirmation appears before submission. Hubtel acceptance is not proof of delivery; carrier charges may apply.</p>
      </section>
    </div>

    <section className="admin-card min-w-0 p-4 sm:p-5" aria-labelledby="sms-history-title">
      <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 id="sms-history-title" className="text-sm font-extrabold text-white">Recent sends</h3><p className="mt-0.5 text-xs text-slate-400">Hubtel batch reference and accepted status.</p></div><span className="text-xs text-slate-500">Latest {data?.campaigns.length ?? 0}</span></div>
      {data?.campaigns.length ? <div className="nice-scroll mt-3 space-y-2 overflow-x-auto">{data.campaigns.map((campaign) => {
        const status = String(campaign.data.status ?? "unknown");
        const accepted = Number(campaign.data.accepted ?? 0);
        const requested = Number(campaign.data.requested ?? 0);
        return <div key={campaign.id} className="flex min-w-[400px] flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg border border-white/5 bg-white/[0.025] px-3 py-2 text-xs">
          <span className="font-semibold text-slate-200">{localDate(campaign.createdAt)} · {accepted}/{requested} accepted</span>
          <span className={status === "submitted" ? "font-bold text-emerald-300" : "font-bold text-red-300"}>{status}</span>
          <span className="font-mono text-slate-500">{typeof campaign.data.batchId === "string" ? campaign.data.batchId : "No batch ID"}</span>
        </div>;
      })}</div> : <p className="mt-3 text-sm text-slate-500">No campaigns sent from this workspace yet.</p>}
    </section>
  </div>;
}
