// Builds a copy of Rigby's Review to give to friends: release/Rigbys-Review-for-friends.zip
//
//   node scripts/share/build-share.mjs
//   node scripts/share/build-share.mjs --installer   (only the clean installer: release/Rigbys-Review-Setup.exe)
//
// What's in the zip: the Windows installer, every reference PDF (materials/references) and a short
// "READ ME FIRST" guide. The app has no course material built in: your friends add the PDFs from the zip (or
// their own files) and the app makes the reviewers. What's left out: your own pictures (materials/arts), your Spotify Client ID (.env), and the
// build machine's folder paths. Your progress, notes and settings live in your own app data folder and are
// never part of an installer. Nothing in materials/ is changed or moved: PDFs are copied.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, copyFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const release = join(root, 'release');
const stage = join(release, 'share-staging', 'Rigbys-Review-for-friends');
const zip = join(release, 'Rigbys-Review-for-friends.zip');
const step = (m) => console.log(`\n== ${m}`);

// ------------------------------------------------------------------ 1. build the app without your data
step('Building the share installer (your pictures and Spotify ID left out)');
const env = {
  ...process.env,
  SHARE_BUILD: '1',
  // real environment values win over .env in Vite, so these blank your Client ID for this build only
  VITE_SPOTIFY_CLIENT_ID: '',
  VITE_SPOTIFY_REDIRECT_URI: '',
  // keep your user folder and project path out of the compiled program (\x1f separates flags, paths have spaces)
  CARGO_ENCODED_RUSTFLAGS: [`--remap-path-prefix=${homedir()}=~`, `--remap-path-prefix=${root}=.`].join('\x1f'),
};
const r = spawnSync('npm', ['run', 'tauri:build'], { cwd: root, env, stdio: 'inherit', shell: true });
if (r.status !== 0) { console.error('Build failed.'); process.exit(1); }

// ------------------------------------------------------------------ 2. check nothing personal slipped in
step('Checking the build for personal traces');
const user = homedir().split(/[\\/]/).pop();
const clientId = (() => {
  try { return (readFileSync(join(root, '.env'), 'utf8').match(/^VITE_SPOTIFY_CLIENT_ID=(.*)$/m)?.[1] ?? '').trim(); } catch { return ''; }
})();
const needles = [user, clientId].filter((s) => s && s.length >= 4);
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const binary = walk(join(root, 'src-tauri/target/release')).find((p) => /\.exe$/i.test(p) && !/[\\/](deps|build|bundle)[\\/]/.test(p));
const scan = [...walk(join(root, 'dist')), ...(binary ? [binary] : [])];
const found = [];
for (const f of scan) {
  const buf = readFileSync(f);
  for (const n of needles) if (buf.includes(Buffer.from(n)) || buf.includes(Buffer.from(n.toLowerCase()))) found.push(`${f.slice(root.length + 1)} contains "${n === clientId ? 'your Spotify Client ID' : n}"`);
}
// your pictures from materials/arts keep their file name (plus a hash) when bundled
const arts = existsSync(join(root, 'materials/arts')) ? readdirSync(join(root, 'materials/arts')).map((n) => n.replace(/\.[^.]+$/, '')).filter((n) => n.length > 3) : [];
for (const f of walk(join(root, 'dist'))) { const name = f.split(/[\\/]/).pop(); if (arts.some((a) => name.startsWith(a))) found.push(`dist has your picture ${name}`); }
if (found.length) { console.error('Stopped: personal data found in the build:\n  ' + found.join('\n  ')); process.exit(1); }
console.log(`  clean (${scan.length} files checked)`);

if (process.argv.includes('--installer')) {
  const dir = join(root, 'src-tauri/target/release/bundle/nsis');
  const out = join(release, 'Rigbys-Review-Setup.exe');
  mkdirSync(release, { recursive: true });
  copyFileSync(join(dir, readdirSync(dir).find((f) => f.endsWith('-setup.exe'))), out);
  for (const d of ['src-tauri/target', 'src-tauri/gen', 'dist']) rmSync(join(root, d), { recursive: true, force: true });
  console.log(`\nDone: ${out} (${(statSync(out).size / 1048576).toFixed(1)} MB)`);
  process.exit(0);
}

// ------------------------------------------------------------------ 3. put the share folder together
step('Assembling the share folder');
rmSync(join(release, 'share-staging'), { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
const nsis = join(root, 'src-tauri/target/release/bundle/nsis');
const setup = readdirSync(nsis).find((f) => f.endsWith('-setup.exe'));
copyFileSync(join(nsis, setup), join(stage, 'Rigbys-Review-Setup.exe'));
cpSync(join(root, 'materials/references'), join(stage, 'References'), { recursive: true, filter: (p) => !/README\.md$/i.test(p) });

// PDFs can name their author in hidden metadata: blank those fields in the copies (same length, so the file
// stays valid). The pages themselves are not changed.
const AUTHOR = /\/Author\s*\(((?:\\.|[^\\)])*)\)/g;
let blanked = 0;
for (const f of walk(join(stage, 'References')).filter((p) => p.toLowerCase().endsWith('.pdf'))) {
  const buf = readFileSync(f);
  const text = buf.toString('latin1');
  let out = text.replace(AUTHOR, (m, v) => m.replace(`(${v})`, `(${' '.repeat(v.length)})`));
  out = out.replace(/\/Author\s*<([0-9A-Fa-f\s]*)>/g, (m, v) => m.replace(`<${v}>`, `<${v.replace(/[0-9A-Fa-f]/g, '0')}>`));
  out = out.replace(/<dc:creator>[\s\S]*?<\/dc:creator>/g, (m) => '<dc:creator>' + ' '.repeat(m.length - 25) + '</dc:creator>');
  out = out.replace(/<pdf:Author>[\s\S]*?<\/pdf:Author>/g, (m) => '<pdf:Author>' + ' '.repeat(m.length - 25) + '</pdf:Author>');
  if (out !== text) { writeFileSync(f, Buffer.from(out, 'latin1')); blanked++; }
}
console.log(`  author metadata blanked in ${blanked} PDF copies`);

writeFileSync(join(stage, 'READ ME FIRST.txt'), `Rigby's Review
==============

A cozy study app with Rigby the cat. Add your study files and it turns them into lessons, practice
questions, flashcards, solvers and games. Everything runs on your own computer, offline.

1. Install
   Unzip this folder first. Then double-click "Rigbys-Review-Setup.exe" and follow the steps.
   (If Windows SmartScreen warns you, click "More info" then "Run anyway": the app isn't signed with a
   paid certificate.)

2. Add the course files
   Open Rigby's Review and drag the "References" folder from this zip onto the window, or press
   "Add files" and choose it. It has the PDFs for Diffcal, Chem, MMW, RPH and UTS, one folder per
   subject. Press "Make reviewers" and wait a moment.

3. Add your own files
   PDF, Word, PowerPoint, Excel, photos of printed pages, e-books and more all work the same way.
   Put a quiz and its answer key in the same subject and the app matches them.
   Your files and your progress stay on your own computer.

4. (Optional) Music
   Spotify: Settings > Audio & music, then enter your own Spotify Client ID
   (free from developer.spotify.com). Or play your own music files from the Music app.

Tip: stuck? Press F1 or click "?" and ask Rigby.
`);

// ------------------------------------------------------------------ 4. zip it and clean up
step('Zipping');
rmSync(zip, { force: true });
const z = spawnSync('powershell', ['-NoProfile', '-Command',
  `Compress-Archive -Path '${stage.replace(/'/g, "''")}' -DestinationPath '${zip.replace(/'/g, "''")}' -CompressionLevel Optimal`], { stdio: 'inherit' });
if (z.status !== 0 || !existsSync(zip)) { console.error('Zipping failed; the folder is in release/share-staging.'); process.exit(1); }
rmSync(join(release, 'share-staging'), { recursive: true, force: true });
for (const d of ['src-tauri/target', 'src-tauri/gen', 'dist']) rmSync(join(root, d), { recursive: true, force: true });
console.log(`\nDone: ${zip} (${(statSync(zip).size / 1048576).toFixed(1)} MB)`);
