import type { Metadata } from "next";
import { ListingForm } from "@/components/listing-form";

export const metadata: Metadata = { title: "Sell furniture", robots: { index: false, follow: false } };

export default function Page() { return <ListingForm />; }
