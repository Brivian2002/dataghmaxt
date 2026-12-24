import { ChatInbox } from "@/components/chat-inbox";

export const metadata = { title: "Customer Support" };

export default function ResellerSupportPage() {
  return <ChatInbox title="Customer support" subtitle="Respond to customers who contacted your storefront." allowNew={false} mode="customer" />;
}
