import type { Metadata } from "next";
import { AdminPage } from "@/components/admin";

export const metadata: Metadata = { title: "Moderation", robots: { index: false, follow: false } };

export default function Page() { return <AdminPage />; }
