import Link from "next/link";

export function FirstTimeBundleNotice({ buyHref = "/buy" }: { buyHref?: string }) {
  return (
    <aside className="first-time-notice" aria-label="First-time data purchase guidance">
      <div className="min-w-0">
        <p className="text-sm font-extrabold text-brand-navy">New to buying data for a number?</p>
        <p className="mt-1 text-sm leading-relaxed text-brand-muted">
          For a new or unfamiliar number, start with a small 1GB bundle to confirm the recipient line and delivery before placing larger orders.
        </p>
      </div>
      <Link href={buyHref} className="btn-outline first-time-notice__action">Start with 1GB</Link>
    </aside>
  );
}
