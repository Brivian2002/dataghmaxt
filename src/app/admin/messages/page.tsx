import { ChatInbox } from "@/components/chat-inbox";
export const metadata = { title: "Messages" };
export default function AdminMessagesPage() { return <ChatInbox title="Reseller messages" subtitle="Manage private conversations with every active reseller." allowNew adminMode mode="private" />; }
