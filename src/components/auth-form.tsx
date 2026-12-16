"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/ui";

const HOME_BY_ROLE: Record<string, string> = {
  super_admin: "/admin",
  admin: "/admin",
  reseller: "/reseller",
  customer: "/buy",
};

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [resellerCode, setResellerCode] = useState("");
  const [accountType, setAccountType] = useState<"customer" | "reseller">("customer");
  const [username, setUsername] = useState("");
  const [storeName, setStoreName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Deep-link support: /register?type=reseller (used by the Resellers page)
  // preselects the reseller signup tab before the customer types anything.
  useEffect(() => {
    if (mode !== "register") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("type") === "reseller") setAccountType("reseller");
    // Agent invite links: /register?ref=CODE locks in the referral - a new
    // reseller registering through it joins that agent's team as a sub-agent.
    const ref = params.get("ref");
    if (ref) setResellerCode(ref.toUpperCase());
  }, [mode]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          mode === "login"
            ? { email, password }
            : {
                email,
                password,
                phone: phone || undefined,
                resellerCode: resellerCode || undefined,
                accountType,
                username: accountType === "reseller" ? username || undefined : undefined,
                storeName: accountType === "reseller" ? storeName || undefined : undefined,
              }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Something went wrong");
        return;
      }
      const role = data.role as string | undefined;
      const home =
        mode === "login"
          ? HOME_BY_ROLE[role ?? ""] ?? "/buy"
          : role === "reseller"
            ? "/reseller"
            : "/buy";
      router.push(home);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card mx-auto w-full max-w-md p-7">
      <div className="flex justify-center"><Logo size="lg" /></div>
      <h1 className="mt-5 text-center text-2xl font-extrabold text-brand-navy">
        {mode === "login" ? "Welcome back" : "Create your account"}
      </h1>
      <p className="mt-1 text-center text-sm text-brand-muted">
        {mode === "login" ? "Sign in to manage orders and earnings" : "Track orders, keep history, join the community"}
      </p>

      {error ? (
        <div className="mt-5 rounded-xl border border-brand-danger/40 bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">{error}</div>
      ) : null}

      <form className="mt-6 space-y-4" onSubmit={submit}>
        <div>
          <p className="label">Email</p>
          <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        </div>
        <div>
          <p className="label">Password</p>
          <input className="input" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" />
        </div>
        {mode === "register" ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAccountType("customer")}
                className={`rounded-xl border px-3 py-2.5 text-sm font-bold transition-colors ${
                  accountType === "customer"
                    ? "border-brand-gold bg-brand-gold/10 text-brand-navy"
                    : "border-brand-line bg-white text-brand-muted hover:border-brand-gold/50"
                }`}
              >
                I&apos;m buying data
              </button>
              <button
                type="button"
                onClick={() => setAccountType("reseller")}
                className={`rounded-xl border px-3 py-2.5 text-sm font-bold transition-colors ${
                  accountType === "reseller"
                    ? "border-brand-gold bg-brand-gold/10 text-brand-navy"
                    : "border-brand-line bg-white text-brand-muted hover:border-brand-gold/50"
                }`}
              >
                I want to resell
              </button>
            </div>
            {accountType === "reseller" ? (
              <>
                <div>
                  <p className="label">Store username</p>
                  <div className="flex items-center gap-2">
                    <span className="hidden shrink-0 rounded-lg bg-brand-cloud px-2.5 py-2 text-xs font-semibold text-brand-muted sm:block">dataghmart.com/</span>
                    <input
                      className="input"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
                      placeholder="my-store"
                    />
                  </div>
                  <p className="mt-1 text-xs text-brand-muted">Your public storefront: dataghmart.com/{username || "yourname"}</p>
                </div>
                <div>
                  <p className="label">Store name (optional)</p>
                  <input className="input" value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder="My Data Hub" />
                </div>
              </>
            ) : (
              <>
                <div>
                  <p className="label">Phone (optional)</p>
                  <input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="024 123 4567" />
                </div>
                <div>
                  <p className="label">Reseller code (optional)</p>
                  <input className="input" value={resellerCode} onChange={(e) => setResellerCode(e.target.value)} placeholder="e.g. DATA10" />
                </div>
              </>
            )}
          </>
        ) : null}
        <button className="btn-gold w-full py-3" disabled={busy}>
          {busy ? <span>{"Please wait\u2026"}</span> : mode === "login" ? "Sign in" : accountType === "reseller" ? <span>{"Create my store \u2192"}</span> : "Create account"}
        </button>
      </form>

      <p className="mt-5 text-center text-sm text-brand-muted">
        {mode === "login" ? (
          <>New to DataGHmart? <Link href="/register" className="font-bold text-brand-goldHover hover:underline">Create an account</Link></>
        ) : (
          <>Already have an account? <Link href="/login" className="font-bold text-brand-goldHover hover:underline">Sign in</Link></>
        )}
      </p>
    </div>
  );
}
