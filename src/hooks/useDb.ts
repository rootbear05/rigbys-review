import { useEffect, useMemo, useState, useSyncExternalStore, type DependencyList } from 'react';
import { subscribe, getVersion, isReady } from '@/database/db';

/** Current database version; changes after every write. */
export function useDbVersion() {
  return useSyncExternalStore(subscribe, getVersion, getVersion);
}

/** Run a synchronous query and re-run it whenever the database changes or deps change. */
export function useDbQuery<T>(fn: () => T, deps: DependencyList): T {
  const v = useDbVersion();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => (isReady() ? fn() : (undefined as T)), [v, ...deps]);
}

export function useMediaQuery(q: string) {
  const [m, setM] = useState(() => (typeof window !== 'undefined' ? window.matchMedia(q).matches : false));
  useEffect(() => {
    const mq = window.matchMedia(q);
    const h = () => setM(mq.matches);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, [q]);
  return m;
}

export function useInterval(fn: () => void, ms: number | null) {
  useEffect(() => {
    if (ms === null) return;
    const id = setInterval(fn, ms);
    return () => clearInterval(id);
  }, [fn, ms]);
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
