import { ChatInbox } from "@/components/chat-inbox";
export const metadata = { title: "Messages" };
export default function AdminMessagesPage() { return <ChatInbox title="Support inbox" subtitle="Reply to reseller and customer conversations." allowNew={false} />; }
