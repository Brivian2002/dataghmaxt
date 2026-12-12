import { PAYMENT_LABELS, SUPPLIER_LABELS, type Tone } from "@/lib/state";

const TONE_CLASSES: Record<Tone, string> = {
  gold: "bg-brand-gold/15 text-brand-goldHover",
  success: "bg-brand-success/15 text-emerald-700",
  danger: "bg-brand-danger/15 text-red-700",
  info: "bg-brand-info/15 text-blue-700",
  muted: "bg-brand-navy/10 text-brand-muted",
  warn: "bg-amber-500/15 text-amber-700",
};

export function Badge({ tone = "muted", children }: { tone?: Tone; children: React.ReactNode }) {
  return <span className={`chip ${TONE_CLASSES[tone]}`}>{children}</span>;
}

export function PaymentPill({ status }: { status: string }) {
  const meta = PAYMENT_LABELS[status] ?? { label: status, tone: "muted" as Tone };
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function SupplierPill({ status }: { status: string }) {
  const meta = SUPPLIER_LABELS[status] ?? { label: status, tone: "muted" as Tone };
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export function HealthPill({ status }: { status: string }) {
  const tone = status === "healthy" ? "success" : status === "degraded" ? "warn" : status === "down" ? "danger" : "muted";
  return <Badge tone={tone}>{status}</Badge>;
}

export function StatCard({
  label,
  value,
  hint,
  accent,
}: {
  label: string;
  value: string;
  hint?: string;
  accent?: boolean;
}) {
  return (
    <div className={`card p-5 ${accent ? "border-brand-gold/50" : ""}`}>
      <p className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">{label}</p>
      <p className={`mt-2 text-2xl font-extrabold ${accent ? "text-brand-goldHover" : "text-brand-navy"}`}>{value}</p>
      {hint ? <p className="mt-1 text-xs text-brand-muted">{hint}</p> : null}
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
    <div className="card flex flex-col items-center justify-center gap-2 p-10 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-gold/15 text-xl">📦</div>
      <p className="font-semibold text-brand-navy">{title}</p>
      {hint ? <p className="text-sm text-brand-muted">{hint}</p> : null}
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
