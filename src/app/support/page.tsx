import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { ChatInbox } from "@/components/chat-inbox";
export const metadata = { title: "Support", robots: { index: false, follow: false } };
export default async function SupportPage({ searchParams }: { searchParams: Promise<{ store?: string }> }) { if (!(await getSessionUser())) redirect("/login"); const params = await searchParams; return <main className="mx-auto max-w-6xl px-4 py-8"><ChatInbox title="Customer support" subtitle="Send a private message about your order or account." mode="customer" storeSlug={params.store} /></main>; }
