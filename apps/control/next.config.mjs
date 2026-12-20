/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@setu/shared'],
  eslint: { ignoreDuringBuilds: true },
  basePath: process.env.SETU_BASE_PATH || undefined,
};
export default nextConfig;
