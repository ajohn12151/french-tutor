/** @type {import('next').NextConfig} */
const nextConfig = {
  // node:sqlite is a built-in Node module. Next must not try to bundle it for
  // the server runtime, or it resolves to an empty stub at build time.
  serverExternalPackages: ["node:sqlite"],
};

export default nextConfig;
