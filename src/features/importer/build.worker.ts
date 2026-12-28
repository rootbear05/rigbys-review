// Makes the reviewer away from the screen, so the app stays smooth while a long file is worked through.
import { buildReviewer } from '@/features/reviewer/build';
import type { ParsedDoc } from './types';

self.onmessage = (e: MessageEvent<{ doc: ParsedDoc; name: string; subject: string }>) => {
  const { doc, name, subject } = e.data;
  try { self.postMessage({ built: buildReviewer(doc, name, subject) }); } catch (err) { self.postMessage({ error: String((err as Error)?.stack ?? err) }); }
};
