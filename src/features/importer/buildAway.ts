// Runs the reviewer builder in a worker; where workers are not possible it runs right here.
import type { Built } from '@/features/reviewer/build';
import { CannotRead, throwIfAborted, type ParsedDoc } from './types';

export async function buildAway(doc: ParsedDoc, name: string, subject: string, signal?: AbortSignal): Promise<Built> {
  throwIfAborted(signal);
  const here = async () => (await import('@/features/reviewer/build')).buildReviewer(doc, name, subject);
  let worker: Worker;
  try { worker = new Worker(new URL('./build.worker.ts', import.meta.url), { type: 'module' }); } catch { return here(); }
  try {
    return await new Promise<Built>((ok, no) => {
      signal?.addEventListener('abort', () => no(new CannotRead('Import cancelled.', 'cancelled')), { once: true });
      worker.onmessage = (e: MessageEvent<{ built?: Built; error?: string }>) => (e.data.built ? ok(e.data.built) : no(new Error(e.data.error)));
      // the worker itself could not start: not the fault of the file
      worker.onerror = (e) => { e.preventDefault(); here().then(ok, no); };
      worker.postMessage({ doc, name, subject });
    });
  } finally { worker.terminate(); }
}
