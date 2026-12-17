import { DeliveryTrackerPanel } from "@/components/delivery-tracker-panel";
import { TrackerControl } from "@/components/tracker-control";

export const metadata = { title: "Delivery tracker" };

export default function AdminDeliveryTrackerPage() {
  return (
    <div className="space-y-5">
      <div className="admin-card p-5 sm:p-6">
        <p className="text-lg font-extrabold text-white">Delivery operations</p>
        <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-400">
          Monitor the live delivery scanner and see the latest fulfilment activity without leaving the admin dashboard.
        </p>
      </div>
      <TrackerControl />
      <DeliveryTrackerPanel />
    </div>
  );
}
