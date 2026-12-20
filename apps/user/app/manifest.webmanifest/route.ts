const BASE = process.env.SETU_BASE_PATH ?? '';

const MANIFEST = {
  name: 'SafeDrive — Citizen',
  short_name: 'SafeDrive',
  description: 'Crash detection, SOS and golden-hour response for citizens.',
  start_url: `${BASE}/`,
  scope: `${BASE}/`,
  display: 'standalone',
  background_color: '#ffffff',
  theme_color: '#dc2626',
  icons: [
    { src: `${BASE}/icon-192.png`, sizes: '192x192', type: 'image/png' },
    { src: `${BASE}/icon-512.png`, sizes: '512x512', type: 'image/png' },
  ],
};

export function GET() {
  return new Response(JSON.stringify(MANIFEST), {
    headers: { 'content-type': 'application/manifest+json' },
  });
}
