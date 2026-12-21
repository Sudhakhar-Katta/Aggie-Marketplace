import type { Metadata } from "next";
import { ListingDetail } from "@/components/listing-detail";

// Generic title: the listing loads in the browser (preview data or Firestore), so the server has nothing to read here.
export const metadata: Metadata = { title: "Listing" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ListingDetail id={id} />;
}
