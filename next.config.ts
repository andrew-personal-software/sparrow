import type { NextConfig } from "next";

const nextConfig: NextConfig = {
    agentRules: false,
    // The demo build is served inside the portfolio site at /sparrow (see src/client/demo.ts).
    basePath: process.env.NEXT_PUBLIC_DEMO === "1" ? "/sparrow" : undefined,
    // Default is 10 MB, which cuts off attachments (limit is 25 MB).
    experimental: { proxyClientMaxBodySize: "30mb" },
};

export default nextConfig;
