import type { Metadata, Viewport } from "next";
import { DM_Sans, Instrument_Serif } from "next/font/google";
import { MarketplaceProvider } from "@/components/marketplace-provider";
import { EarlyAccessProvider } from "@/components/launch";
import { firstPaintScript } from "@/lib/first-paint";
import "./globals.css";

// Lilac look (DESIGN.md): DM Sans for everything, Instrument Serif italic for one accent word in a heading (<em>).
// Both self-hosted by next/font and exposed as CSS variables for globals.css.
const sans = DM_Sans({ subsets: ["latin"], display: "swap", variable: "--font-sans-face" });
const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: "italic", display: "swap", variable: "--font-serif-face" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://127.0.0.1:3000"),
  title: { default: "Aggie Marketplace: furniture from UC Davis students", template: "%s | Aggie Marketplace" },
  description: "Secondhand furniture from UC Davis students who are moving out. Message the seller and pick it up around Davis.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#B4A7FF" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // The script adds attributes to <html> before React starts, so React is told to leave them alone (suppressHydrationWarning).
  return <html lang="en" data-scroll-behavior="smooth" className={`${sans.variable} ${serif.variable}`} suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: firstPaintScript }} /></head><body><MarketplaceProvider><EarlyAccessProvider>{children}</EarlyAccessProvider></MarketplaceProvider></body></html>;
}
