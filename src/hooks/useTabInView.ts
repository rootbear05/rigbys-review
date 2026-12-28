import { useEffect, useRef } from 'react';

/** Keeps the chosen tab of a row that scrolls sideways (a phone) on the screen. */
export function useTabInView<T extends HTMLElement>(dep: unknown) {
  const row = useRef<T>(null);
  useEffect(() => {
    const el = row.current, on = el?.querySelector<HTMLElement>('[aria-current="page"]');
    if (el && on) el.scrollLeft = on.offsetLeft - el.offsetLeft - (el.clientWidth - on.offsetWidth) / 2;
  }, [dep]);
  return row;
}
