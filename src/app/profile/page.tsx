import type { Metadata } from "next";
import { ProfilePage } from "@/components/profile";

export const metadata: Metadata = { title: "Your account", robots: { index: false, follow: false } };

export default function Page() { return <ProfilePage />; }
