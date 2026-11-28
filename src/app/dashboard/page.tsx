import type { Metadata } from "next";
import { DashboardGate } from "@/components/route-gates";

export const metadata: Metadata = {
  title: "Your dashboard",
  robots: { index: false, follow: false },
};

export default function DashboardPage() {
  return <DashboardGate />;
}
