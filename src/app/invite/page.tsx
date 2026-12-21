import type { Metadata } from "next";
import { InvitePage } from "@/components/opens-soon";

export const metadata: Metadata = { title: "Your invite", robots: { index: false, follow: false } };

export default function Page() { return <InvitePage />; }
