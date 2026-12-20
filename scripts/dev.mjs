// Launches all four Next apps with basePath (/user, /ambulance, /hospital, /control) behind the gateway.
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';
const apps = [
  { name: 'user', port: 3001 },
  { name: 'ambulance', port: 3002 },
  { name: 'hospital', port: 3003 },
  { name: 'control', port: 3004 },
];

let shuttingDown = false;
const children = [];

function spawnChild(cmd, args, opts) {
  const child = spawn(cmd, args, { cwd: root, stdio: 'inherit', ...opts });
  children.push(child);
  child.on('exit', code => {
    if (code && !shuttingDown) console.error(`[dev] ${cmd} exited with code ${code}`);
  });
  return child;
}

for (const app of apps) {
  const cwd = path.join(root, 'apps', app.name);
  const bin = path.join(cwd, 'node_modules', '.bin', isWin ? 'next.cmd' : 'next');
  if (!fs.existsSync(bin)) {
    console.error(`Missing ${bin}. Run "pnpm install" first.`);
    process.exit(1);
  }
  spawnChild(bin, ['dev', '-p', String(app.port)], {
    cwd,
    env: { ...process.env, SETU_BASE_PATH: `/${app.name}`, PORT: String(app.port) },
    shell: isWin,
  });
}

spawnChild(process.execPath, [path.join(root, 'scripts', 'gateway.mjs')], {
  env: { ...process.env, PORT: '3000' },
});

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const c of children) {
    if (isWin && c.pid) {
      try { spawn('taskkill', ['/pid', String(c.pid), '/T', '/F'], { stdio: 'ignore' }); } catch { /* ignore */ }
    } else {
      try { c.kill('SIGTERM'); } catch { /* ignore */ }
    }
  }
  setTimeout(() => process.exit(0), 700);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
