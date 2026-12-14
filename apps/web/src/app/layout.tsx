import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";

export const metadata: Metadata = {
  title: {
    default: "SupplySphere — The operating system for manufacturing",
    template: "%s · SupplySphere"
  },
  description:
    "SupplySphere unifies suppliers, procurement, inventory, production, quality and dispatch into one beautifully simple operations platform.",
  applicationName: "SupplySphere",
  keywords: ["manufacturing", "supply chain", "MRP", "inventory", "procurement", "production"],
  openGraph: {
    title: "SupplySphere",
    description: "The operating system for manufacturing.",
    type: "website"
  }
};

export const viewport: Viewport = {
  themeColor: "#08080a",
  width: "device-width",
  initialScale: 1
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-paper font-sans text-ink antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
