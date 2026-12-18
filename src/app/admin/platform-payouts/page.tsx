import { PlatformPayoutsAdmin } from "@/components/platform-payouts-admin";

export const metadata = { title: "Payouts" };

export default function AdminPlatformPayoutsPage() {
  return (
    <div className="space-y-5">
      <div><h1 className="admin-head">Payouts</h1><p className="admin-sub mt-1">Create and reconcile platform or reseller payouts.</p></div>
      <PlatformPayoutsAdmin />
    </div>
  );
}
