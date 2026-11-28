import { Suspense } from "react";
import type { Metadata } from "next";
import { BrowsePage } from "@/components/browse";

export const metadata: Metadata = {
  title: "Browse furniture",
  description: "Browse secondhand furniture from UC Davis students, with pickup around Davis.",
};

export default function Browse() {
  return <Suspense><BrowsePage /></Suspense>;
}
