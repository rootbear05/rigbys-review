// Platform detection and thin wrappers around Tauri commands.
// Everything here degrades gracefully when not running inside Tauri.

export type PlatformKind = 'tauri' | 'capacitor' | 'web';

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function isCapacitor(): boolean {
  return typeof window !== 'undefined' && !!(window as any).Capacitor?.isNativePlatform?.();
}

export function platformKind(): PlatformKind {
  if (isTauri()) return 'tauri';
  if (isCapacitor()) return 'capacitor';
  return 'web';
}

export async function invoke<T>(cmd: string, args?: any, options?: any): Promise<T> {
  if (!isTauri()) throw new Error(`Desktop-only command "${cmd}" is not available in this build.`);
  const core = await import('@tauri-apps/api/core');
  return core.invoke<T>(cmd, args, options);
}

export interface ScannedFile {
  path: string;
  name: string;
  ext: string;
  size: number;
  mtime: number;
  /** path relative to the scan root, using "/" separators */
  rel: string;
}

export const desktop = {
  appDataDir: () => invoke<string>('app_data_dir'),
  scanDir: (root: string) => invoke<ScannedFile[]>('scan_dir', { root }),
  readFile: async (path: string): Promise<Uint8Array> => {
    const buf = await invoke<ArrayBuffer | number[]>('read_file_bytes', { path });
    return buf instanceof ArrayBuffer ? new Uint8Array(buf) : new Uint8Array(buf as number[]);
  },
  writeFile: (path: string, bytes: Uint8Array) =>
    invoke<void>('write_file_bytes', bytes, { headers: { 'x-path': encodeURIComponent(path) } }),
  pathExists: (path: string) => invoke<boolean>('path_exists', { path }),
  /** only copies the app made itself (added files and backups) can be removed */
  removeOwnFile: (path: string) => invoke<boolean>('remove_own_file', { path }),
  /** Opens a file in its own program. The app may do that only for places like Documents and Downloads: a file elsewhere (another drive) is shown in its folder instead. */
  openPath: async (path: string) => {
    const opener = await import('@tauri-apps/plugin-opener');
    await opener.openPath(path).catch(() => opener.revealItemInDir(path));
  },
  openUrl: async (url: string) => {
    const opener = await import('@tauri-apps/plugin-opener');
    return opener.openUrl(url);
  },
  pickFolder: async (title = 'Choose a folder'): Promise<string | null> => {
    const dialog = await import('@tauri-apps/plugin-dialog');
    const r = await dialog.open({ directory: true, multiple: false, title });
    return typeof r === 'string' ? r : null;
  },
  pickSavePath: async (defaultPath: string, ext: string): Promise<string | null> => {
    const dialog = await import('@tauri-apps/plugin-dialog');
    return (await dialog.save({ defaultPath, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] })) ?? null;
  },
  pickOpenFile: async (exts: string[]): Promise<string | null> => {
    const dialog = await import('@tauri-apps/plugin-dialog');
    const r = await dialog.open({ multiple: false, filters: [{ name: 'Files', extensions: exts }] });
    return typeof r === 'string' ? r : null;
  },
  spotifyLoopback: (authUrl: string, port: number) =>
    invoke<string>('spotify_loopback_auth', { authUrl, port }),
};

/** Trigger a browser download of bytes (web / capacitor). */
export function downloadBytes(bytes: Uint8Array | string, filename: string, mime = 'application/octet-stream') {
  const blob = new Blob([bytes as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Desktop: asks where the file goes and returns that place. Browser: downloads it. False when it was cancelled. */
export async function saveFile(data: Uint8Array | string, name: string, mime = 'application/octet-stream'): Promise<string | boolean> {
  if (!isTauri()) { downloadBytes(data, name, mime); return true; }
  const path = await desktop.pickSavePath(name, name.split('.').pop() ?? 'txt');
  if (!path) return false;
  await desktop.writeFile(path, typeof data === 'string' ? new TextEncoder().encode(data) : data);
  return path;
}

/** Ask the user to pick files (web fallback). */
export function pickFilesWeb(accept: string, multiple = true): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.onchange = () => resolve(Array.from(input.files ?? []));
    input.addEventListener('cancel', () => resolve([]));
    input.click();
  });
}
