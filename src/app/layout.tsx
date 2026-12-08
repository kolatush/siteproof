import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Flash } from "@/components/Flash";
import { Inter, Overpass } from "next/font/google";
import "./globals.css";
import { APP_ENV, envBanner, indexable } from "@/lib/env";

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
  ...(indexable(APP_ENV) ? {} : { robots: { index: false, follow: false } }),
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#13242e" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const banner = envBanner(APP_ENV);
  return (
    <html lang="en-GB" className={`${inter.variable} ${overpass.variable}`}>
      <body>
        {banner && <div className={`envbar envbar-${APP_ENV}`} role="note">{banner}</div>}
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
