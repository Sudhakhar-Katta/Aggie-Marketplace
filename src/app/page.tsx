import { Suspense } from "react";
import type { Metadata } from "next";
import { HomeGate } from "@/components/route-gates";

export const metadata: Metadata = {
  title: "Aggie Furniture Plus — Your next place, furnished by Aggies",
  description: "Buy and sell secondhand furniture with UC Davis students. Pickup around Davis, no shipping. Discover learns your taste.",
  openGraph: {
    title: "Aggie Furniture Plus — Your next place, furnished by Aggies",
    description: "Buy and sell secondhand furniture with UC Davis students. Pickup around Davis, no shipping.",
    type: "website",
    images: [{ url: "/images/hero.png", width: 1200, height: 630, alt: "A cozy student room furnished with secondhand pieces" }],
  },
  robots: { index: true, follow: true },
};

export default function Page() {
  return <Suspense><HomeGate /></Suspense>;
}
