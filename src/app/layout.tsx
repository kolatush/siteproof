import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Flash } from "@/components/Flash";
import localFont from "next/font/local";
import "./globals.css";
import { APP_ENV, envBanner, indexable } from "@/lib/env";

/* One family everywhere: Archivo (SIL Open Font License), self-hosted. Variable weight and width; headings and money use its narrower cut. */
const archivo = localFont({ src: "./fonts/archivo-latin-wdth-wght.woff2", variable: "--font-archivo", weight: "100 900", style: "normal", display: "swap", declarations: [{ prop: "font-stretch", value: "62% 125%" }] });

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
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#14232b" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const banner = envBanner(APP_ENV);
  return (
    <html lang="en-GB" className={archivo.variable}>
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
