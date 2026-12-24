import { ChatInbox } from "@/components/chat-inbox";

export const metadata = { title: "Customer Support" };

export default function AdminSupportPage() {
  return <ChatInbox title="Customer support" subtitle="Respond to customers from the main DataGHmart store." allowNew={false} staffReplies mode="customer" />;
}
