import type { Metadata } from "next";
import { ComingSoon } from "@/components/coming-soon";

export const metadata: Metadata = {
  title: { absolute: "Aggie Marketplace opens January 11" },
  description: "Buy and sell used furniture with UC Davis students. Pickup around Davis, no shipping. Opens Monday, January 11.",
  openGraph: {
    title: "Aggie Marketplace opens January 11",
    description: "Buy and sell used furniture with UC Davis students. Pickup around Davis, no shipping.",
    type: "website",
  },
  // Draft for review: keep it out of search until it's approved and becomes the public page.
  robots: { index: false, follow: false },
};

export default function Page() {
  return <ComingSoon />;
}
