/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@setu/shared'],
  eslint: { ignoreDuringBuilds: true },
};
export default nextConfig;
