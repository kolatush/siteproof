import type { NextConfig } from "next";
import { appEnv, indexable } from "./src/lib/env";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["pg", "bcryptjs"],
  experimental: { serverActions: { bodySizeLimit: "60mb" } },
  // Keep the Dev and Sandbox sites out of search results (see src/lib/env.ts).
  async headers() {
    return indexable(appEnv()) ? [] : [{ source: "/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] }];
  },
};

export default nextConfig;
