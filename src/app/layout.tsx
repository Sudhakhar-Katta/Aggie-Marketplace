import type { Metadata, Viewport } from "next";
import { Schibsted_Grotesk } from "next/font/google";
import { MarketplaceProvider } from "@/components/marketplace-provider";
import { firstPaintScript } from "@/lib/first-paint";
import "./globals.css";

// Schibsted Grotesk (DESIGN.md). Variable font, self-hosted by next/font; exposed as --font-sans for globals.css.
const grotesk = Schibsted_Grotesk({ subsets: ["latin"], display: "swap", variable: "--font-grotesk" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://127.0.0.1:3000"),
  title: { default: "Aggie Marketplace: furniture from UC Davis students", template: "%s | Aggie Marketplace" },
  description: "Secondhand furniture from UC Davis students who are moving out. Message the seller and pick it up around Davis.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#FBFAF6" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // The script adds attributes to <html> before React starts, so React is told to leave them alone (suppressHydrationWarning).
  return <html lang="en" data-scroll-behavior="smooth" className={grotesk.variable} suppressHydrationWarning><head><script dangerouslySetInnerHTML={{ __html: firstPaintScript }} /></head><body><MarketplaceProvider>{children}</MarketplaceProvider></body></html>;
}
