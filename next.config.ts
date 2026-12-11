import type { NextConfig } from "next";
import { appEnv, indexable } from "./src/lib/env";

const isDev = process.env.NODE_ENV !== "production";

/* Browser protection on every page.
   Enforced now: no other site may show SiteProof inside a frame (stops click-tricks on admin buttons such as Confirm
   payment), no plugins, forms and <base> only to SiteProof itself, and HTTPS only.
   The full content policy below runs in report-only mode first: browsers log anything it would block in the console
   without blocking it. Once a week on Dev shows no reports (Google Maps, map tiles, the inspector camera), move it to
   the enforced header. */
const enforced = ["frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", ...(isDev ? [] : ["upgrade-insecure-requests"])].join("; ");
const full = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://maps.googleapis.com https://maps.gstatic.com https://challenges.cloudflare.com`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' blob: data: https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://*.googleapis.com https://*.gstatic.com https://*.google.com https://*.ggpht.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self' https://*.googleapis.com https://*.google.com https://*.gstatic.com https://nominatim.openstreetmap.org",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "frame-src https://challenges.cloudflare.com",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const security = [
  { key: "Content-Security-Policy", value: enforced },
  { key: "Content-Security-Policy-Report-Only", value: full },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Camera (inspector photos, profile photo) and location (on-site check, site pin) for SiteProof's own pages only.
  { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=(self), payment=(), usb=(), serial=(), bluetooth=(), browsing-topics=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["pg", "bcryptjs"],
  experimental: { serverActions: { bodySizeLimit: "60mb" } },
  async headers() {
    // Keep the Dev and Sandbox sites out of search results (see src/lib/env.ts).
    const robots = indexable(appEnv()) ? [] : [{ key: "X-Robots-Tag", value: "noindex, nofollow" }];
    return [{ source: "/:path*", headers: [...security, ...robots] }];
  },
};

export default nextConfig;
