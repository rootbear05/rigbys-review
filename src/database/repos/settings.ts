import { all, get, run } from '../db';
import { parseJson } from '@/utils';

export function getSetting<T>(key: string, fallback: T): T {
  const row = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
  return row ? parseJson<T>(row.value, fallback) : fallback;
}

export function setSetting(key: string, value: unknown) {
  run('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [
    key,
    JSON.stringify(value),
  ]);
}

export function allSettings(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const r of all<{ key: string; value: string }>('SELECT key, value FROM settings')) {
    out[r.key] = parseJson(r.value, null);
  }
  return out;
}
