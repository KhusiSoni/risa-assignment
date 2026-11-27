import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Pin the tracing root to this folder (a lockfile exists higher up).
  outputFileTracingRoot: process.cwd(),
  // LangChain + Supabase run on the Node.js runtime, not Edge.
  serverExternalPackages: ["@langchain/core", "langchain", "@langchain/google-genai"],
};

export default nextConfig;
