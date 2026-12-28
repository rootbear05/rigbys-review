// The ways files get into the import window: file dialog, folder dialog, camera, drop and paste.
import { emit } from '@/services/events';
import { addFiles, writeNote } from './importStore';
import { fromDrop, fromFile } from './gather';

const trouble = (e: unknown) => emit('toast', { title: 'The files could not be opened', body: (e as Error)?.message ?? String(e), kind: 'error' });

function ask(setup: (input: HTMLInputElement) => void): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.style.display = 'none';
    setup(input);
    const done = (files: File[]) => { input.remove(); resolve(files); };
    input.onchange = () => done(Array.from(input.files ?? []));
    input.addEventListener('cancel', () => done([]));
    document.body.appendChild(input);
    input.click();
  });
}

/** Any file can be picked: what cannot be read says so, and why. */
export async function chooseFiles(subjectId?: number | null) {
  try { const files = await ask(() => undefined); if (files.length) addFiles(files.map((f) => fromFile(f)), { subjectId }); } catch (e) { trouble(e); }
}
export async function chooseFolder(subjectId?: number | null) {
  try { const files = await ask((i) => { (i as any).webkitdirectory = true; }); if (files.length) addFiles(files.map((f) => fromFile(f)), { subjectId }); } catch (e) { trouble(e); }
}
export async function takePhoto(subjectId?: number | null) {
  try { const files = await ask((i) => { i.accept = 'image/*'; i.capture = 'environment'; i.multiple = false; }); if (files.length) addFiles(files.map((f) => fromFile(f)), { subjectId }); } catch (e) { trouble(e); }
}
export const canChooseFolder = () => typeof document !== 'undefined' && 'webkitdirectory' in document.createElement('input') && !window.matchMedia('(pointer: coarse)').matches;
export const hasCamera = () => window.matchMedia('(pointer: coarse)').matches;

const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
const inField = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest('input, textarea, select, [contenteditable="true"], .math-input, [data-own-paste]');

/** Files can be dropped or pasted anywhere in the app. */
export function listenEverywhere(onDrag: (over: boolean) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const over = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    onDrag(true);
    // there is no reliable "left the window" event: the hint goes when nothing is reported any more
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => onDrag(false), 600);
  };
  const drop = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    if (timer) clearTimeout(timer);
    onDrag(false);
    fromDrop(e.dataTransfer!).then((list) => { if (list.length) addFiles(list); }, trouble);
  };
  const paste = (e: ClipboardEvent) => {
    if (inField(e.target) || document.querySelector('.modal-backdrop:not(.imp-back)')) return;
    const data = e.clipboardData;
    const files = Array.from(data?.files ?? []);
    if (files.length) {
      e.preventDefault();
      // screenshots all arrive as "image.png"
      addFiles(files.map((f) => fromFile(f, /^image\.png$/i.test(f.name) ? `Screenshot ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }).replace(/:/g, '.')}.png` : f.name)).map((f) => ({ ...f, name: f.rel })));
      return;
    }
    const text = data?.getData('text/plain').trim() ?? '';
    if (text.length < 60) return;
    e.preventDefault();
    const html = data?.getData('text/html') ?? '';
    writeNote({ title: '', text, html: /<(h[1-6]|table|ul|ol|li|b|strong|p)\b/i.test(html) ? html : undefined });
  };
  window.addEventListener('dragover', over);
  window.addEventListener('drop', drop);
  window.addEventListener('paste', paste);
  return () => {
    if (timer) clearTimeout(timer);
    window.removeEventListener('dragover', over);
    window.removeEventListener('drop', drop);
    window.removeEventListener('paste', paste);
  };
}
