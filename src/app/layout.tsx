import type { Metadata, Viewport } from "next";
import { MarketplaceProvider } from "@/components/marketplace-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Aggie Furniture Plus — Make yourself at home", template: "%s | Aggie Furniture Plus" },
  description: "A second home for good furniture. Browse, save, and share affordable secondhand furniture with UC Davis students.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#FAF9F6" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en" data-scroll-behavior="smooth"><body><MarketplaceProvider>{children}</MarketplaceProvider></body></html>;
}
