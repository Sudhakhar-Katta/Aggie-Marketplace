import type { Metadata } from "next";
import { LoginGate } from "@/components/route-gates";

export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return <LoginGate />;
}
