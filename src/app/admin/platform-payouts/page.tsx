import { PlatformPayoutsAdmin } from "@/components/platform-payouts-admin";

export const metadata = { title: "Platform Payouts" };

export default function AdminPlatformPayoutsPage() {
  return (
    <div className="space-y-5">
      <div>
        <h1 className="admin-head">Platform payouts</h1>
        <p className="admin-sub mt-1">Record manual company payouts, dispatch a DataMart wallet payout, or initiate a tracked payout for an active reseller.</p>
      </div>
      <PlatformPayoutsAdmin />
    </div>
  );
}
