// About your companion: live preview of every expression, a name and look, custom sprite imports,
// voice preview, and the full dialogue history.
import { useState } from 'react';
import type { AppProps } from '@/app/registry';
import type { Expression } from '@/types';
import { useCompanion } from '@/stores/companionStore';
import { useSettings } from '@/stores/settingsStore';
import { CompanionSprite } from './CompanionSprite';
import { EXPRESSION_MAP, SPRITE_FILES, type SpriteKey } from './companionConfig';
import { setCustomSprite, clearCustomSprites, useCustomSprites, fileToDataUrl } from './customSprites';
import { companionHistory } from '@/database/repos/misc';
import { useDbQuery } from '@/hooks/useDb';
import { Tabs, Field, Toggle, toast, confirmDialog } from '@/components/ui';
import { pickFilesWeb } from '@/services/platform';
import { say as shown } from '@/components/Say';
import { PageDialogue } from './Companion';
import { GuideSearch } from './GuidePanel';

type Tab = 'meet' | 'guide' | 'sprites' | 'history';
const SAMPLE: Partial<Record<Expression, string>> = {
  neutral: 'Ready when you are.', happy: 'That went well!', excited: 'Ooh, a new topic!', thinking: 'Hmm, let me think about that…',
  confused: 'Wait, which formula was that?', surprised: 'Whoa, perfect score?!', disappointed: 'Aw, that one slipped by.',
  encouraging: 'You can do this. One step at a time.', celebrating: 'Level up! Party time!', studying: 'Let\'s focus for a bit.',
};

export default function CompanionApp({ win }: AppProps) {
  const [tab, setTab] = useState<Tab>(win.props?.tab === 'guide' ? 'guide' : 'meet');
  const { expression, talking, say, evilLaugh, setExpression, current } = useCompanion();
  const comp = useSettings((s) => s.settings.companion);
  const dialogue = useSettings((s) => s.settings.dialogue);
  const update = useSettings((s) => s.update);
  const custom = useCustomSprites();
  const history = useDbQuery(() => (tab === 'history' ? companionHistory(300) : []), [tab, current?.id]) ?? [];

  const preview = (e: Expression) => {
    if (e === 'evil') { evilLaugh(); return; }
    setExpression(e);
    say({ expression: e, text: SAMPLE[e] ?? '…' }, 'preview');
  };

  const importSprite = async (key: SpriteKey) => {
    const [f] = await pickFilesWeb('image/png,image/webp,image/gif,image/jpeg', false);
    if (!f) return;
    if (f.size > 4 * 1024 * 1024) { toast('Image too large', 'Use an image under 4 MB.', 'warning'); return; }
    setCustomSprite(key, await fileToDataUrl(f));
    update({ companion: { useCustomSprites: true } });
    toast('Sprite imported', `${key} now uses your image.`);
  };

  return (
    <div className="col" style={{ height: '100%', gap: 0 }}>
      <div style={{ padding: '8px 8px 0' }}>
        <Tabs<Tab> tabs={[{ id: 'meet', label: comp.name || 'Companion' }, { id: 'guide', label: 'Ask ' + (comp.name || 'Rigby') }, { id: 'sprites', label: 'Sprites' }, { id: 'history', label: 'History' }]} value={tab} onChange={setTab} />
      </div>
      <div className="grow" style={{ overflow: 'auto', padding: 12 }}>
        {tab === 'meet' && (
          <div className="col" style={{ gap: 12 }}>
            <div className="companion-stage">
              <CompanionSprite expression={expression} talking={talking} size={220} />
            </div>
            <PageDialogue />
            <div>
              <div className="small muted" style={{ marginBottom: 4 }}>Try an expression (transitions cross-fade smoothly):</div>
              <div className="row wrap">
                {(Object.keys(EXPRESSION_MAP) as Expression[]).map((e) => (
                  <button key={e} className="chip" aria-pressed={expression === e} onClick={() => preview(e)}>{EXPRESSION_MAP[e].label}</button>
                ))}
              </div>
            </div>
            <Field label="Name">
              <input className="input" defaultValue={comp.name} maxLength={24} onBlur={(e) => update({ companion: { name: e.target.value.trim() || 'Rigby' } })} />
            </Field>
            <div className="row wrap" style={{ gap: 16 }}>
              <Toggle checked={dialogue.voice} onChange={(v) => update({ dialogue: { voice: v } })} label="Animalese voice" />
              <Toggle checked={dialogue.evilLaughs} onChange={(v) => update({ dialogue: { evilLaughs: v } })} label="Occasional evil laugh" />
              <Toggle checked={dialogue.showCompanion} onChange={(v) => update({ dialogue: { showCompanion: v } })} label="Show on the board & in study" />
            </div>
            <Field label={`Voice pitch (${dialogue.voicePitch.toFixed(2)})`}>
              <input type="range" min={0.6} max={1.6} step={0.05} value={dialogue.voicePitch} onChange={(e) => update({ dialogue: { voicePitch: +e.target.value } })} />
            </Field>
            <Field label={`Text speed (${dialogue.speed} characters/second)`}>
              <input type="range" min={10} max={120} step={5} value={dialogue.speed} onChange={(e) => update({ dialogue: { speed: +e.target.value } })} />
            </Field>
            <div><button className="btn sm" onClick={() => say({ expression: 'happy', text: `Hi, I'm ${comp.name}! This is how I sound when I talk. Hehe.` }, 'preview')}>Hear voice</button></div>
          </div>
        )}

        {tab === 'guide' && (
          <div className="col" style={{ gap: 12 }}>
            <PageDialogue />
            <GuideSearch autoFocus showAll />
          </div>
        )}

        {tab === 'sprites' && (
          <div className="col" style={{ gap: 12 }}>
            <p className="small muted" style={{ margin: 0 }}>
              Your character art is used for every expression. You can swap any sprite for another image (PNG with transparency works best).
              Imported images stay on this device and are included in backups.
            </p>
            <Toggle checked={comp.useCustomSprites} onChange={(v) => update({ companion: { useCustomSprites: v } })} label="Use imported sprites" />
            <div className="sprite-grid">
              {(Object.keys(SPRITE_FILES) as SpriteKey[]).map((k) => (
                <div key={k} className="card col" style={{ alignItems: 'center', gap: 6 }}>
                  <img src={(comp.useCustomSprites && custom[k]) || SPRITE_FILES[k]} alt={`${k} sprite`} style={{ height: 110, objectFit: 'contain' }} />
                  <strong className="small">{k}</strong>
                  <span className="tiny muted">{custom[k] ? 'custom image' : 'default art'}</span>
                  <div className="row">
                    <button className="btn sm" onClick={() => importSprite(k)}>Import…</button>
                    {custom[k] && <button className="btn sm ghost" onClick={() => setCustomSprite(k, null)}>Reset</button>}
                  </div>
                </div>
              ))}
            </div>
            {Object.keys(custom).length > 0 && (
              <div><button className="btn sm danger" onClick={async () => { if (await confirmDialog('Remove imported sprites?', 'All expressions go back to the default art.', { danger: true })) clearCustomSprites(); }}>Remove all imported sprites</button></div>
            )}
          </div>
        )}

        {tab === 'history' && (
          <ol className="list">
            {history.map((r) => (
              <li key={r.id} className="small" style={{ padding: '6px 0', borderBottom: '1px dashed var(--c-secondary)' }}>
                <span className="badge">{EXPRESSION_MAP[r.expression as Expression]?.label ?? r.expression}</span> {shown(r.text)}
                <div className="tiny muted">{new Date(r.created_at).toLocaleString()}</div>
              </li>
            ))}
            {!history.length && <li className="muted small">Nothing said yet.</li>}
          </ol>
        )}
      </div>
    </div>
  );
}
