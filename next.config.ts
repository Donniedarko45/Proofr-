import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Keep Node-native / PDF worker packages external so App Router server
  // routes load them directly from node_modules without bundler worker issues.
  serverExternalPackages: ["unpdf", "nodemailer"],
};

export default nextConfig;
