import { Suspense } from "react";
import type { Metadata } from "next";
import { WelcomeFlow } from "@/components/welcome";

export const metadata: Metadata = { title: "Get started", robots: { index: false, follow: false } };

export default function WelcomePage() {
  return <Suspense><WelcomeFlow /></Suspense>;
}
