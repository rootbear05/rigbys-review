// Opens Rigby's Review on your phone, from your computer, over your home Wi-Fi.
//
//   npm run phone
//
// It builds the web version and serves it over https (a self-signed certificate, made on this computer), then
// prints the link to open on your phone and the Redirect URI to add to your Spotify app. Phones need https for
// the Spotify sign-in. Your computer and phone must be on the same Wi-Fi. Stop it with Ctrl+C.
import { spawnSync, spawn } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const PORT = 5443; // keep in step with PHONE_PORT in vite.config.ts
const env = { ...process.env, PHONE: '1' };

console.log('\nBuilding the web version...');
const b = spawnSync('npx', ['vite', 'build'], { cwd: root, env, stdio: 'inherit', shell: true });
if (b.status !== 0) { console.error('Build failed.'); process.exit(1); }

// home-network addresses (IPv4, not the computer's own loopback)
const ips = Object.values(networkInterfaces()).flat()
  .filter((n) => n && n.family === 'IPv4' && !n.internal)
  .map((n) => n.address)
  .sort((a, b) => Number(!/^192\.168\./.test(a)) - Number(!/^192\.168\./.test(b)));

console.log(`
==================================================================
 Rigby's Review on your phone
==================================================================
 1. On your phone (same Wi-Fi as this computer), open:
${ips.map((ip) => `      https://${ip}:${PORT}`).join('\n') || '      (no Wi-Fi address found: is this computer on Wi-Fi?)'}
    Your browser will warn that the connection isn't private: that's the
    home-made certificate. Tap "Advanced", then "Proceed" / "Show details",
    then "visit this website".

 2. Spotify (once): at developer.spotify.com > your app > Settings,
    add this Redirect URI and Save:
${ips.map((ip) => `      https://${ip}:${PORT}/callback`).join('\n')}

 3. In the app: Music > Connect Spotify. Phones play through the Spotify
    app: open Spotify on the phone, then pick it under Devices.

 Ctrl+C stops it.
==================================================================
`);

const p = spawn('npx', ['vite', 'preview'], { cwd: root, env, stdio: 'inherit', shell: true });
p.on('exit', (code) => process.exit(code ?? 0));
