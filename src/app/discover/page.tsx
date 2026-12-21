import type { Metadata } from "next";
import { DiscoverPage } from "@/components/discover";

export const metadata: Metadata = {
  title: "Discover",
  description: "Compare furniture from UC Davis students two at a time and get picks that fit your taste.",
};

export default function Page() { return <DiscoverPage />; }
