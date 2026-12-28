import { useEffect, useRef } from 'react';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** For windows on top of everything: takes the focus, keeps Tab inside, closes with Escape, gives the focus back. */
export function useDialog<T extends HTMLElement>(onClose: () => void) {
  const ref = useRef<T>(null);
  const close = useRef(onClose);
  close.current = onClose;
  // read while drawing: a field with autoFocus already has the focus when effects run
  const before = useRef<HTMLElement | null | undefined>(undefined);
  if (before.current === undefined) before.current = document.activeElement as HTMLElement | null;
  useEffect(() => {
    const box = ref.current;
    if (box && !box.contains(document.activeElement)) (box.querySelector<HTMLElement>('[data-first]') ?? box).focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      // only the window on top answers
      const all = document.querySelectorAll('[data-dialog]');
      if (!box || all[all.length - 1] !== box) return;
      if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close.current(); return; }
      if (e.key !== 'Tab') return;
      const list = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null);
      if (!list.length) { e.preventDefault(); return; }
      const first = list[0], last = list[list.length - 1], at = document.activeElement;
      if (!box.contains(at)) { e.preventDefault(); first.focus(); } else if (e.shiftKey && (at === first || at === box)) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => { document.removeEventListener('keydown', onKey, true); if (before.current?.isConnected) before.current.focus({ preventScroll: true }); };
  }, []);
  return ref;
}
