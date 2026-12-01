import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Flash } from "@/components/Flash";
import { Inter, Overpass } from "next/font/google";
import "./globals.css";

/* Same fonts as the prototype, self-hosted at build time: Overpass on the public site, Inter in the signed-in areas. */
const inter = Inter({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-inter", display: "swap" });
const overpass = Overpass({ subsets: ["latin"], weight: ["400", "600", "800"], variable: "--font-overpass", display: "swap" });

export const metadata: Metadata = {
  title: { default: "SiteProof", template: "%s · SiteProof" },
  description: "Independent stage inspections and escrow-backed payments for building projects in Nigeria.",
  icons: {
    icon: [{ url: "/favicon.ico", sizes: "48x48" }, { url: "/siteproof-app-icon.svg", type: "image/svg+xml" }, { url: "/siteproof-app-icon-192.png", type: "image/png", sizes: "192x192" }],
    shortcut: "/favicon.ico",
    apple: "/siteproof-app-icon-180.png",
  },
  manifest: "/manifest.webmanifest",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#13242e" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" className={`${inter.variable} ${overpass.variable}`}>
      <body>
        <header className="top">
          <Link href="/" className="brand"><img src="/siteproof-app-icon.svg" alt="" />SiteProof</Link>
        </header>
        {children}
        <p className="powered">Powered by <a href="https://stratvanta.com" target="_blank" rel="noopener">stratvanta.com</a></p>
        <Suspense><Flash /></Suspense>
      </body>
    </html>
  );
}
