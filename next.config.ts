import type { NextConfig } from "next";

export default {
  agentRules: false,
  serverExternalPackages: ["playwright-core"],
  experimental: { agentUpgrade: false, serverActions: { bodySizeLimit: "21mb" } }, // document uploads
} satisfies NextConfig;
