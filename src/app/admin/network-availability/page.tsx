import Link from "next/link";
import { NetworkAvailabilityControls } from "@/components/network-availability-controls";

export const metadata = { title: "Network availability" };

export default function NetworkAvailabilityPage() {
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="section-eyebrow">GLOBAL STORE CONTROL</p>
          <h1 className="admin-head mt-1">Network availability</h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-300">
            Manage the shared availability switches for the main storefront and every reseller store.
          </p>
        </div>
        <Link href="/admin" className="btn-outline-dark btn-sm">Back to dashboard</Link>
      </header>

      <NetworkAvailabilityControls endpoint="/api/admin/network-availability" />
    </div>
  );
}
