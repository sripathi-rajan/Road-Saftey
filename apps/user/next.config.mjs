/** @type {import('next').NextConfig} */
const ZONES = [
  { prefix: '/ambulance', origin: process.env.AMBULANCE_ORIGIN },
  { prefix: '/hospital', origin: process.env.HOSPITAL_ORIGIN },
  { prefix: '/control', origin: process.env.CONTROL_ORIGIN },
];

const nextConfig = {
  transpilePackages: ['@setu/shared'],
  eslint: { ignoreDuringBuilds: true },
  basePath: process.env.SETU_BASE_PATH || undefined,
  // Multi-zone deployment: this app owns "/" and proxies the other three apps so everything stays on one origin.
  async rewrites() {
    return ZONES
      .filter(z => !!z.origin)
      .flatMap(z => {
        const origin = String(z.origin).replace(/\/+$/, '');
        return [
          { source: z.prefix, destination: `${origin}${z.prefix}` },
          { source: `${z.prefix}/:path*`, destination: `${origin}${z.prefix}/:path*` },
        ];
      });
  },
};
export default nextConfig;
