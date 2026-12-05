import type { Metadata } from "next";
import { HomeGate } from "@/components/route-gates";

export const metadata: Metadata = {
  title: { absolute: "Aggie Marketplace: furniture from UC Davis students who are moving out" },
  description: "Secondhand furniture from UC Davis students. Message the seller and pick it up around Davis. No shipping.",
  openGraph: {
    title: "Aggie Marketplace: furniture from UC Davis students who are moving out",
    description: "Buy and sell secondhand furniture with UC Davis students. Pickup around Davis, no shipping.",
    type: "website",
    images: [{ url: "/images/listings/clean/pixabay-10517293.jpg", width: 800, height: 1000, alt: "An armchair on a plain ivory background" }],
  },
  robots: { index: true, follow: true },
};

export default function Page() {
  return <HomeGate />;
}
