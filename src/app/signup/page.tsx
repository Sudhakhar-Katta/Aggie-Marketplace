import { Suspense } from "react";
import type { Metadata } from "next";
import { SignupGate } from "@/components/route-gates";

export const metadata: Metadata = {
  title: "Create your account",
  robots: { index: false, follow: false },
};

export default function SignupPage() {
  return <Suspense><SignupGate /></Suspense>;
}
