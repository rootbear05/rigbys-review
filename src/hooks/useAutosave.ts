import { useEffect, useRef } from 'react';

/** Saves a moment after the last change, and at once when the field leaves the screen. */
export function useAutosave<T>(value: T, save: (v: T) => void, ms = 500) {
  const now = useRef({ value, save, waiting: false });
  now.current.save = save;
  const before = useRef(value);
  useEffect(() => {
    if (Object.is(before.current, value)) return;
    before.current = value;
    now.current.value = value;
    now.current.waiting = true;
    const t = setTimeout(() => { now.current.waiting = false; now.current.save(value); }, ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  useEffect(() => () => { if (now.current.waiting) { now.current.waiting = false; now.current.save(now.current.value); } }, []);
}
