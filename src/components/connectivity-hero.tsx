import Link from "next/link";
import { Logo } from "@/components/ui";
import { BRAND } from "@/lib/brand";

type ConnectivityHeroProps = {
  storeName?: string;
  tagline?: string | null;
  about?: string | null;
  buyHref?: string;
  trackHref?: string;
  supportHref?: string;
  badge?: string;
  logoUrl?: string | null;
};

const NETWORKS = [
  { label: "MTN", tone: "bg-[#ffd000] text-[#171717]", dot: "bg-[#171717]" },
  { label: "Telecel", tone: "bg-[#e53b3b] text-white", dot: "bg-white" },
  { label: "AirtelTigo", tone: "bg-[#1172b8] text-white", dot: "bg-white" },
];

export function ConnectivityHero({
  storeName = BRAND.name,
  tagline = BRAND.heroSubtitle,
  about,
  buyHref = "/buy",
  trackHref = "/track",
  supportHref,
  badge = BRAND.heroBadge,
  logoUrl,
}: ConnectivityHeroProps) {
  return (
    <section className="connectivity-hero relative isolate overflow-hidden">
      <div className="connectivity-grid" aria-hidden="true" />
      <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:py-20 lg:grid-cols-[0.95fr_1.05fr] lg:py-24">
        <div className="relative z-10">
          <div className="mb-6 flex items-center gap-3">
            <span className="connectivity-logo">
              {logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- reseller-controlled logo URL
                <img src={logoUrl} alt={`${storeName} logo`} className="h-10 w-10 rounded-full object-cover" />
              ) : storeName === BRAND.name ? <Logo onDark /> : <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-gold text-sm font-black text-brand-navy">{storeName.trim().slice(0, 2).toUpperCase()}</span>}
            </span>
          </div>
          <p className="connectivity-badge">{badge}</p>
          <h1 className="mt-5 max-w-xl text-4xl font-black leading-[1.02] tracking-tight text-[#101827] sm:text-6xl">
            {storeName === BRAND.name ? <>{BRAND.name}.<br /><span className="text-[#075985]">Ghana data bundles.</span></> : <>{storeName}<br /><span className="text-[#075985]">keeps you connected.</span></>}
          </h1>
          <p className="mt-5 max-w-xl text-base font-semibold leading-relaxed text-[#24344a] sm:text-lg">{tagline || "Affordable Ghana data bundles, secure checkout and support when you need it."}</p>
          {storeName === BRAND.name ? <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#24344a]/80">DataGHmart (also written “Data GH Mart”) is a Ghana-based online store for MTN, Telecel and AirtelTigo mobile data bundles.</p> : about ? <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#24344a]/80">{about}</p> : null}
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={buyHref} className="connectivity-primary">Buy data now <span aria-hidden="true">→</span></Link>
            <Link href={trackHref} className="connectivity-secondary">Track an order</Link>
            {supportHref ? <a href={supportHref} className="connectivity-secondary">Talk to us</a> : null}
          </div>
          <div className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-xs font-extrabold uppercase tracking-[0.14em] text-[#24344a]/75">
            <span>Current bundle offers</span><span>Secure checkout</span><span>Order support</span>
          </div>
        </div>

        <div className="connectivity-stage relative mx-auto h-[360px] w-full max-w-[560px] sm:h-[420px]" aria-label="Animated network connectivity visual">
          <div className="signal-orbit orbit-one" aria-hidden="true" /><div className="signal-orbit orbit-two" aria-hidden="true" /><div className="signal-orbit orbit-three" aria-hidden="true" />
          <div className="connectivity-sun" aria-hidden="true" />
          <div className="phone-card phone-left"><span className="phone-icon">◔</span><span>CALLING</span><strong>Connected</strong></div>
          <div className="phone-card phone-right"><span className="phone-icon">◉</span><span>DATA FLOW</span><strong>LIVE</strong></div>
          <div className="network-wheel">
            {NETWORKS.map((network, index) => <div key={network.label} className={`network-pill network-pill-${index} ${network.tone}`}><i className={network.dot} />{network.label}</div>)}
            <div className="wheel-core"><span className="wheel-bars"><b /><b /><b /><b /></span><small>GHA · ONLINE</small></div>
          </div>
          <div className="person person-one" aria-hidden="true"><span className="person-head" /><span className="person-body" /></div>
          <div className="person person-two" aria-hidden="true"><span className="person-head" /><span className="person-body" /></div>
          <span className="floating-signal signal-a">•••</span><span className="floating-signal signal-b">)))</span><span className="floating-signal signal-c">✦</span>
        </div>
      </div>
    </section>
  );
}
