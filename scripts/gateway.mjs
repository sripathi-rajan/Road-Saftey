// Zero-dependency same-origin gateway for local dev/demo.
// /user, /ambulance, /hospital, /control -> the four Next apps (each run with SETU_BASE_PATH=/<app>).
// One origin means one localStorage + realtime events across all apps.
import http from 'node:http';
import net from 'node:net';

const PORT = Number(process.env.PORT || 3000);
const ROUTES = [
  { prefix: '/user', target: Number(process.env.USER_PORT || 3001), name: 'user' },
  { prefix: '/ambulance', target: Number(process.env.AMBULANCE_PORT || 3002), name: 'ambulance' },
  { prefix: '/hospital', target: Number(process.env.HOSPITAL_PORT || 3003), name: 'hospital' },
  { prefix: '/control', target: Number(process.env.CONTROL_PORT || 3004), name: 'control' },
];

function matchHttp(url = '') {
  const pathname = url.split('?')[0];
  const direct = ROUTES.find(r => pathname === r.prefix || pathname.startsWith(`${r.prefix}/`));
  if (direct) return direct;
  // Safety net: some Next dev assets/sockets are requested without the basePath prefix.
  if (pathname === '/_next/webpack-hmr') {
    const q = url.includes('?') ? new URLSearchParams(url.slice(url.indexOf('?') + 1)) : new URLSearchParams();
    const page = q.get('page') || '';
    return ROUTES.find(r => page === r.prefix || page.startsWith(`${r.prefix}/`)) || ROUTES[0];
  }
  return null;
}

function matchWs(url = '') {
  const pathname = url.split('?')[0];
  const direct = ROUTES.find(r => pathname.startsWith(`${r.prefix}/`) || pathname === r.prefix);
  if (direct) return direct;
  if (pathname === '/_next/webpack-hmr') {
    const q = url.includes('?') ? new URLSearchParams(url.slice(url.indexOf('?') + 1)) : new URLSearchParams();
    const page = q.get('page') || '';
    return ROUTES.find(r => page === r.prefix || page.startsWith(`${r.prefix}/`)) || ROUTES[0];
  }
  return null;
}

const server = http.createServer((req, res) => {
  const route = matchHttp(req.url);
  if (!route) {
    if (req.url === '/' || req.url === '') {
      res.writeHead(302, { Location: '/user' });
      res.end();
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('SafeDrive gateway: open /user, /ambulance, /hospital or /control');
    return;
  }
  const headers = {
    ...req.headers,
    host: `127.0.0.1:${route.target}`,
    'x-forwarded-host': req.headers.host || '',
    'x-forwarded-proto': 'http',
  };
  const proxy = http.request({ host: '127.0.0.1', port: route.target, method: req.method, path: req.url, headers }, up => {
    res.writeHead(up.statusCode || 502, up.headers);
    up.pipe(res);
  });
  proxy.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(502, { 'content-type': 'text/html; charset=utf-8' });
      res.end(
        `<body style="font-family:Inter,system-ui,sans-serif;padding:40px;color:#171717">` +
        `<h2>${route.name} app is not ready yet</h2>` +
        `<p style="color:#525252">No server answered on <code>127.0.0.1:${route.target}</code>. ` +
        `Wait a few seconds for <code>next dev</code> to compile, then reload.</p></body>`,
      );
    } else {
      res.end();
    }
  });
  req.pipe(proxy);
});

server.on('upgrade', (req, socket, head) => {
  const route = matchWs(req.url);
  if (!route) { socket.destroy(); return; }
  const upstream = net.connect(route.target, '127.0.0.1', () => {
    const lines = [`${req.method || 'GET'} ${req.url} HTTP/1.1`];
    for (let i = 0; i < req.rawHeaders.length; i += 2) lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
    upstream.write(`${lines.join('\r\n')}\r\n\r\n`);
    if (head && head.length) upstream.write(head);
    upstream.pipe(socket);
    socket.pipe(upstream);
  });
  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
});

server.listen(PORT, () => {
  console.log(`\n  SafeDrive gateway  ->  http://localhost:${PORT}  (/ redirects to /user)`);
  for (const r of ROUTES) console.log(`    ${r.prefix.padEnd(11)} ->  127.0.0.1:${r.target}`);
  console.log('  All four apps share one origin, so demo data and live events sync across them.\n');
});
