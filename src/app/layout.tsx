import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import { MarketplaceProvider } from "@/components/marketplace-provider";
import "./globals.css";

// Brand face (DESIGN.md). Variable font, self-hosted by next/font; exposed as --font-manrope for globals.css.
const manrope = Manrope({ subsets: ["latin"], display: "swap", variable: "--font-manrope" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://127.0.0.1:3000"),
  title: { default: "Aggie Furniture Plus — Make yourself at home", template: "%s | Aggie Furniture Plus" },
  description: "A second home for good furniture. Browse, save, and share affordable secondhand furniture with UC Davis students.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#F5F6F3" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" data-scroll-behavior="smooth" className={manrope.variable}><body><MarketplaceProvider>{children}</MarketplaceProvider></body></html>;
}
