import type { NextConfig } from "next";
import { withEve } from "eve/next";

const nextConfig: NextConfig = {
  agentRules: false,
  experimental: { agentUpgrade: false, serverActions: { bodySizeLimit: "21mb" } }, // document uploads
};

// Runs the agent in ./agent next to the app and forwards /eve/v1/* to it.
export default withEve(nextConfig);
