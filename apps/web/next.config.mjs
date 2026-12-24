/** @type {import('next').NextConfig} */
import { guestDevelopmentOrigins } from "./lib/network/portal-address.mjs";

const nextConfig = {
  logging: {
    incomingRequests: {
      ignore: [
        /^\/wifi\//,
        /^\/api\/public\//,
        /^\/api\/account\/vouchers/,
        /^\/api\/account\/transactions/,
      ],
    },
    serverFunctions: false,
    browserToTerminal: false,
  },
  allowedDevOrigins: guestDevelopmentOrigins(),
  // The repository keeps its own AGENTS.md; `next dev` must not write one here.
  agentRules: false,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
