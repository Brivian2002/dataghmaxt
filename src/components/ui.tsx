import { PAYMENT_LABELS, SUPPLIER_LABELS, type Tone } from "@/lib/state";

/**
 * Tone chips readable on BOTH light storefront surfaces and dark dashboard
 * panels (medium-saturation backgrounds + mid-tone text).
 */
const TONE_CLASSES: Record<Tone, string> = {
  gold: "bg-brand-gold/20 text-amber-600",
  success: "bg-emerald-500/15 text-emerald-600",
  danger: "bg-red-500/15 text-red-600",
  info: "bg-blue-500/15 text-blue-600",
  muted: "bg-slate-500/15 text-slate-600",
  warn: "bg-amber-500/15 text-amber-600",
};

/** Slightly brighter chip set for use on dark dashboard panels. */
const TONE_CLASSES_DARK: Record<Tone, string> = {
  gold: "bg-brand-gold/20 text-brand-goldLight",
  success: "bg-emerald-500/15 text-emerald-300",
  danger: "bg-red-500/15 text-red-300",
  info: "bg-blue-500/15 text-blue-300",
  muted: "bg-white/10 text-slate-300",
  warn: "bg-amber-500/15 text-amber-300",
};

export function Badge({ tone = "muted", children }: { tone?: Tone; children: React.ReactNode }) {
  return <span className={`chip ${TONE_CLASSES[tone]}`}>{children}</span>;
}

export function BadgeDark({ tone = "muted", children }: { tone?: Tone; children: React.ReactNode }) {
  return <span className={`chip ${TONE_CLASSES_DARK[tone]}`}>{children}</span>;
}

export function PaymentPill({ status, dark = false }: { status: string; dark?: boolean }) {
  const meta = PAYMENT_LABELS[status] ?? { label: status, tone: "muted" as Tone };
  return <span className={`chip ${dark ? TONE_CLASSES_DARK[meta.tone] : TONE_CLASSES[meta.tone]}`}>{meta.label}</span>;
}

export function SupplierPill({ status, dark = false }: { status: string; dark?: boolean }) {
  const meta = SUPPLIER_LABELS[status] ?? { label: status, tone: "muted" as Tone };
  return <span className={`chip ${dark ? TONE_CLASSES_DARK[meta.tone] : TONE_CLASSES[meta.tone]}`}>{meta.label}</span>;
}

export function HealthPill({ status, dark = false }: { status: string; dark?: boolean }) {
  const tone = status === "healthy" ? "success" : status === "degraded" ? "warn" : status === "down" ? "danger" : "muted";
  return (
    <span className={`chip ${dark ? TONE_CLASSES_DARK[tone] : TONE_CLASSES[tone]}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${status === "healthy" ? "bg-emerald-500" : status === "degraded" ? "bg-amber-500" : status === "down" ? "bg-red-500" : "bg-slate-400"}`} />
      {status}
    </span>
  );
}

/** Datamart-style dark stat card with an icon chip. */
export function StatCard({
  label,
  value,
  hint,
  accent,
  icon,
  tone = "neutral",
}: {
  label: string;
  value: string;
  hint?: string;
  accent?: boolean;
  icon?: string;
  tone?: "neutral" | "blue" | "green" | "purple" | "gold";
}) {
  const iconTone = {
    neutral: "bg-white/5 text-slate-300",
    blue: "bg-blue-500/15 text-blue-300",
    green: "bg-emerald-500/15 text-emerald-300",
    purple: "bg-violet-500/15 text-violet-300",
    gold: "bg-brand-gold/15 text-brand-goldLight",
  }[tone];
  return (
    <div className={`admin-card admin-card-hover min-w-0 p-2.5 sm:p-4 ${accent ? "border-brand-gold/40" : ""}`}>
      <div className="flex items-start justify-between gap-2 sm:gap-3">
        <p className="min-w-0 text-[10px] font-bold uppercase tracking-wide text-slate-400 sm:text-[11px] sm:tracking-wider">{label}</p>
        {icon ? (
          <span className={`stat-icon rounded-lg ${accent ? "bg-brand-gold/15 text-brand-goldLight" : iconTone}`}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icon} /></svg>
          </span>
        ) : null}
      </div>
      <p className={`mt-1 break-words text-lg font-extrabold leading-tight sm:mt-1.5 sm:text-xl ${accent ? "text-brand-goldLight" : "text-white"}`}>{value}</p>
      {hint ? <p className="mt-1 text-xs text-slate-400">{hint}</p> : null}
    </div>
  );
}

export function SectionHead({
  eyebrow,
  title,
  sub,
  center,
}: {
  eyebrow?: string;
  title: string;
  sub?: string;
  center?: boolean;
}) {
  return (
    <div className={center ? "text-center" : ""}>
      {eyebrow ? <p className="section-eyebrow">{eyebrow}</p> : null}
      <h2 className="section-title mt-1">{title}</h2>
      <div className={`underline-bar ${center ? "mx-auto" : ""}`} />
      {sub ? <p className="mt-4 max-w-2xl text-sm text-brand-muted sm:text-base" style={center ? { marginInline: "auto" } : undefined}>{sub}</p> : null}
    </div>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="admin-card flex flex-col items-center justify-center gap-2 p-10 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/5 text-xl">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="text-slate-400" aria-hidden="true"><path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" /><path d="m3 8 9 5 9-5M12 13v8" /></svg>
      </div>
      <p className="font-semibold text-white">{title}</p>
      {hint ? <p className="text-sm text-slate-400">{hint}</p> : null}
    </div>
  );
}

export function NetworkDot({ network }: { network: string }) {
  const map: Record<string, string> = { MTN: "bg-[#FFCC00] text-black", TELECEL: "bg-[#E60000] text-white", AIRTELTIGO: "bg-[#0066B3] text-white" };
  const labels: Record<string, string> = { MTN: "MTN", TELECEL: "T", AIRTELTIGO: "AT" };
  return (
    <span className={`inline-flex h-8 w-8 items-center justify-center rounded-full text-xs font-extrabold ${map[network] ?? "bg-brand-navy text-white"}`}>
      {labels[network] ?? network.slice(0, 2)}
    </span>
  );
}

/** Brand logo: circular golden badge + wordmark. */
export function Logo({ size = "md", onDark }: { size?: "sm" | "md" | "lg"; onDark?: boolean }) {
  const dim = size === "sm" ? "h-8 w-8" : size === "lg" ? "h-16 w-16" : "h-10 w-10";
  return (
    <span className="inline-flex items-center gap-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.jpg" alt="DataGHmart logo" className={`${dim} rounded-full object-cover ring-2 ring-white/70 shadow-card`} />
      <span className={`text-lg font-extrabold tracking-tight ${onDark ? "text-white" : "text-brand-navy"}`}>
        Data<span className="text-brand-goldHover">GH</span>mart
      </span>
    </span>
  );
}
