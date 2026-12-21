import type { Metadata } from "next";
import { InboxPage } from "@/components/inbox";

export const metadata: Metadata = { title: "Inbox", robots: { index: false, follow: false } };

export default function Page() { return <InboxPage />; }
