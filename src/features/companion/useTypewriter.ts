import { useCallback, useEffect, useRef, useState } from 'react';
import { useSettings } from '@/stores/settingsStore';
import { speakChar } from '@/services/sound';

/**
 * Reveals `text` one character at a time. Speed, instant mode and the Animalese voice
 * come from Settings → Dialogue. Punctuation adds natural pauses.
 */
export function useTypewriter(text: string, opts: { voice?: boolean; pitch?: number; onDone?: () => void } = {}) {
  const { speed, instant } = useSettings((s) => s.settings.dialogue);
  const [count, setCount] = useState(instant ? text.length : 0);
  const raf = useRef<number | null>(null);
  const state = useRef({ i: 0, nextAt: 0 });
  const doneRef = useRef(opts.onDone);
  doneRef.current = opts.onDone;

  useEffect(() => {
    if (raf.current) cancelAnimationFrame(raf.current);
    if (instant || !text) {
      setCount(text.length);
      doneRef.current?.();
      return;
    }
    state.current = { i: 0, nextAt: performance.now() + 80 };
    setCount(0);
    const perChar = 1000 / Math.max(5, speed);
    const tick = (now: number) => {
      const st = state.current;
      let changed = false;
      while (st.i < text.length && now >= st.nextAt) {
        const ch = text[st.i];
        st.i++;
        changed = true;
        if (opts.voice !== false) speakChar(ch, { pitch: opts.pitch });
        const pause = /[.!?]/.test(ch) ? 7 : /[,;:]/.test(ch) ? 3.5 : ch === '\n' ? 5 : 1;
        st.nextAt += perChar * pause;
      }
      if (changed) setCount(st.i);
      if (st.i < text.length) raf.current = requestAnimationFrame(tick);
      else doneRef.current?.();
    };
    raf.current = requestAnimationFrame(tick);
    return () => { if (raf.current) cancelAnimationFrame(raf.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, instant, speed]);

  const skip = useCallback(() => {
    if (raf.current) cancelAnimationFrame(raf.current);
    state.current.i = text.length;
    setCount(text.length);
    doneRef.current?.();
  }, [text]);

  return { shown: text.slice(0, count), done: count >= text.length, skip };
}
