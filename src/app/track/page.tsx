import { SiteFooter, SiteHeader } from "@/components/storefront";
import { TrackClient } from "@/components/track-client";
import { DeliveryTrackerPanel } from "@/components/delivery-tracker-panel";

export const metadata = { title: "Track Order", robots: { index: false, follow: false, googleBot: { index: false, follow: false } } };

export default async function TrackPage({ searchParams }: { searchParams: Promise<{ ref?: string }> }) {
  const params = await searchParams;
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-10">
        <p className="section-eyebrow">No account needed</p>
        <h1 className="mt-1 text-3xl font-extrabold text-brand-navy">Track your order</h1>
        <div className="underline-bar" />
        <p className="mt-4 max-w-xl text-sm text-brand-muted">
          Enter your order reference, transaction ID or the recipient phone number from checkout. No account is required.
        </p>
        <TrackClient initialQuery={params.ref ?? ""} />
        <div className="mt-12">
          <DeliveryTrackerPanel />
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
