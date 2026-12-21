import type { Metadata } from "next";
import { BrowsePage } from "@/components/browse";

export const metadata: Metadata = { title: "Saved", robots: { index: false, follow: false } };

export default function Page() { return <BrowsePage savedOnly />; }
