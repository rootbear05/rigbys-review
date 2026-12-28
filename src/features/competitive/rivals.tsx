// CPU opponents in the Quiz Arena are Rigby's variants: Chef, Evil, Pirate and friends, plus the recoloured
// skins. Each has its own accessories, voice pitch, personality and lines (config/rigbyVariants.ts), and says a
// short line (with the Animalese voice) when the game starts and after each question.
// They stay clearly labeled as computer players.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Expression } from '@/types';
import { CompanionSprite } from '@/features/companion/CompanionSprite';
import { PixelRigby } from './PixelRigby';
import { useTypewriter } from '@/features/companion/useTypewriter';
import { useSettings } from '@/stores/settingsStore';
import { VARIANTS, RIVAL_ORDER, variantLine, type RivalEvent } from '@/config/rigbyVariants';

export type { RivalEvent };

export interface Rival { id: string; name: string; color: string; pitch: number; mood: string }

export const RIVALS: Rival[] = RIVAL_ORDER.map((id) => {
  const v = VARIANTS[id];
  return { id, name: v.name, color: v.color, pitch: v.pitch, mood: v.personality };
});
export const rivalById = (id: string | undefined): Rival => RIVALS.find((r) => r.id === id) ?? RIVALS[0];

export function rivalLine(id: string | undefined, ev: RivalEvent, seed: number): string {
  return variantLine(id, ev, seed);
}

export const rivalExpression = (ev: RivalEvent): Expression =>
  ev === 'correct' || ev === 'win' ? 'celebrating' : ev === 'lead' ? 'evil' : ev === 'wrong' || ev === 'lose' || ev === 'out' ? 'disappointed' : ev === 'behind' ? 'thinking' : 'excited';

/** A Rigby variant with a speech bubble. Lines start after `delay` ms so rivals take turns talking. */
export function RivalAvatar({ rival, line, expression = 'neutral', delay = 0, size = 64, pixel = false }: {
  rival: Rival; line?: string; expression?: Expression; delay?: number; size?: number; pixel?: boolean;
}) {
  const [shown, setShown] = useState('');
  useEffect(() => {
    setShown('');
    if (!line) return;
    const t = setTimeout(() => setShown(line), delay);
    return () => clearTimeout(t);
  }, [line, delay]);
  const voice = useSettings((s) => s.settings.dialogue.voice);
  const { shown: text } = useTypewriter(shown, { voice, pitch: rival.pitch });
  // keep the whole bubble on the stage, below the curtain valance: if the line is long enough to reach the
  // top, the bubble slides down (over the podium sign) instead of being cut off
  const bubble = useRef<HTMLDivElement>(null);
  const [dy, setDy] = useState(0);
  useLayoutEffect(() => {
    const el = bubble.current;
    const stage = el?.closest('.arena-stage');
    if (!el || !stage) { setDy(0); return; }
    const top = el.getBoundingClientRect().top - dy;
    const limit = stage.getBoundingClientRect().top + 30; // the valance is 24px tall
    setDy(Math.max(0, Math.ceil(limit - top)));
  }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="rival">
      {pixel
        ? <PixelRigby expression={shown ? expression : 'neutral'} skin={rival.id} talking={!!shown && text.length < shown.length} size={size} />
        : (
          <div className="rival-sprite">
            <CompanionSprite skinId={rival.id} expression={shown ? expression : 'neutral'} talking={!!shown && text.length < shown.length} size={size} />
          </div>
        )}
      {shown && (
        <div ref={bubble} className="rival-bubble" style={{ borderColor: rival.color, ['--dy' as string]: `${dy}px` }} role="status">
          {/* the full line, invisible, sets the bubble's size up front so it doesn't grow while typing */}
          <span className="bubble-size" aria-hidden>{shown}</span>
          <span className="bubble-text">{text}</span>
        </div>
      )}
    </div>
  );
}

