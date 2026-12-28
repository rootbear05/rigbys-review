// The pin-up tray: pick a sticker, or a picture and a frame, and it goes on the page you're on (or on
// the desk's pin-up board). Also where you import your own pictures.
import { useRef, useState } from 'react';
import { searchMuseum, museumCredit, MUSEUM_IDEAS, type MuseumArt } from './museum';
import { PixelIcon } from '@/components/PixelIcon';
import { toast } from '@/components/ui';
import { useDbQuery } from '@/hooks/useDb';
import { ownedItems } from '@/services/rewards';
import { SHOP } from '@/config/rewards';
import { stickerArtId } from '@/config/cosmetics';
import { artFor } from '@/config/cosmeticArt';
import { FRAMES } from '@/config/deskArt';
import { LETTER_CHARS, LETTER_COLORS, RAINBOW, letterArt } from '@/config/letterArt';
import { LETTER_SCALE } from './PinItem';
import { deskPinBase } from './DeskScene';
import { useShell } from '@/stores/shellStore';
import { openApp } from '@/stores/shellStore';
import { useArtList, useArtSrc, importArt, importArtFromUrl, removeImported, FOLDER_ART_COUNT, type ArtEntry } from './artLibrary';
import { PinFrame } from './PinFrame';
import { placePin, availableFrames, currentLocation, locationLabel } from './pins';
import './pins.css';

const GROUP_LABEL: Record<ArtEntry['group'], string> = {
  yours: 'From materials/arts', imported: 'Imported', rigby: 'Pixel Rigby', scenes: 'Pixel scenes', pixel: 'Pixel pieces',
};

/** Public-domain paintings and prints from the Art Institute of Chicago (CC0). Searching sends only
 *  the words typed; saving downloads that one picture and keeps it on this device. */
function MuseumTab({ onSaved }: { onSaved: (id: string) => void }) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState<MuseumArt[]>([]);
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle');
  const [err, setErr] = useState('');
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [pick, setPick] = useState<MuseumArt | null>(null);
  const [saving, setSaving] = useState(false);
  const run = async (term: string, pg = 1) => {
    if (!term.trim()) return;
    setQ(term); setState('busy'); setErr(''); if (pg === 1) { setItems([]); setPick(null); }
    try {
      const r = await searchMuseum(term.trim(), pg);
      setItems((old) => (pg === 1 ? r.items : [...old, ...r.items])); setMore(r.more); setPage(pg); setState('idle');
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setState('error'); }
  };
  const save = async (a: MuseumArt, pixel: boolean) => {
    setSaving(true);
    try { onSaved(await importArtFromUrl(a.full, museumCredit(a), { pixel })); toast(pixel ? 'Saved as pixel art' : 'Saved to your art', museumCredit(a), 'info'); }
    catch { toast('Couldn’t download that picture', 'The museum’s image server didn’t let it through. Try another one.', 'warning'); }
    finally { setSaving(false); }
  };
  return (
    <div className="col" style={{ gap: 6, minHeight: 0 }}>
      <form className="row" style={{ gap: 4 }} onSubmit={(e) => { e.preventDefault(); run(q); }}>
        <input className="input grow" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search paintings, prints…" aria-label="Search museum art" />
        <button className="btn sm" disabled={state === 'busy' || !q.trim()}>Search</button>
      </form>
      <div className="row wrap" style={{ gap: 4 }}>{MUSEUM_IDEAS.map((t) => <button key={t} className="chip tiny" onClick={() => run(t)}>{t}</button>)}</div>
      <div className="tray-scroll">
        {state === 'error' && <p className="small muted">Couldn’t reach the museum ({err}). Check your internet connection and try again.</p>}
        {state === 'busy' && !items.length && <p className="small muted">Looking…</p>}
        {state === 'idle' && q && !items.length && page === 1 && <p className="small muted">Search for something to see public-domain art.</p>}
        <div className="tray-grid museum">
          {items.map((a) => (
            <button key={a.id} className="tray-art" aria-pressed={pick?.id === a.id} title={`${a.title} — ${a.artist}`} onClick={() => setPick(a)}>
              <img src={a.thumb} alt={a.title} loading="lazy" referrerPolicy="no-referrer" />
            </button>
          ))}
        </div>
        {more && <button className="btn sm ghost" disabled={state === 'busy'} onClick={() => run(q, page + 1)}>More</button>}
      </div>
      {pick && (
        <div className="museum-pick">
          <div className="tiny"><strong>{pick.title}</strong><br /><span className="muted">{pick.artist}</span></div>
          <div className="row" style={{ gap: 4 }}>
            <button className="btn sm" disabled={saving} onClick={() => save(pick, false)}>Save &amp; pin</button>
            <button className="btn sm ghost" disabled={saving} onClick={() => save(pick, true)}>Save as pixel art</button>
          </div>
        </div>
      )}
      <p className="tiny muted" style={{ margin: 0 }}>Public-domain works from the Art Institute of Chicago (CC0). Only your search words are sent; saved pictures stay on this device, with the title and artist kept as the credit.</p>
    </div>
  );
}

/** Pixel letters: type a word to put it up in a row, or tap single characters. */
function LettersTab({ where, put }: { where: string; put: (p: Parameters<typeof placePin>[0] & { x?: number; y?: number; rot?: number }) => boolean }) {
  const [color, setColor] = useState('pink');
  const [word, setWord] = useState('');
  const colorAt = (i: number) => (color === 'rainbow' ? RAINBOW[i % RAINBOW.length] : color);
  const spell = () => {
    const chars = [...word.toUpperCase()].slice(0, 24);
    if (!chars.length) return;
    // one letter's width as a fraction of the page or board, so the word sits in a neat row
    const board = where === 'desk' ? document.querySelector('.desk-board') : null;
    const areaW = board?.clientWidth ?? window.innerWidth;
    const base = board ? deskPinBase(areaW, useShell.getState().mobile) : 150;
    const step = (8 * (base / 50) * LETTER_SCALE * 0.94) / areaW;
    const x0 = Math.max(0.04, 0.5 - (step * (chars.length - 1)) / 2), y = 0.25 + Math.random() * 0.4;
    let n = 0;
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      if (ch === ' ' || !letterArt(ch)) continue;
      if (!put({ kind: 'letter', id: ch, color: colorAt(n++), where, x: Math.min(0.97, x0 + i * step), y, rot: Math.round((Math.random() - 0.5) * 8) })) break;
    }
    setWord('');
  };
  return (
    <div className="tray-scroll">
      <div className="tray-label tiny">Colour</div>
      <div className="row wrap" style={{ gap: 7, padding: 3 }}>
        {LETTER_COLORS.map((c) => <button key={c.id} className="letter-swatch" title={c.name} aria-label={c.name} aria-pressed={color === c.id} style={{ background: c.fill }} onClick={() => setColor(c.id)} />)}
        <button className="letter-swatch rainbow" title="Rainbow" aria-label="Rainbow" aria-pressed={color === 'rainbow'} onClick={() => setColor('rainbow')} />
      </div>
      <form className="row" style={{ gap: 4 }} onSubmit={(e) => { e.preventDefault(); spell(); }}>
        <input className="input grow" value={word} maxLength={24} onChange={(e) => setWord(e.target.value)} placeholder="Type a word…" aria-label="Word to spell in pixel letters" />
        <button className="btn sm" disabled={!word.trim()}>Put up</button>
      </form>
      <div className="tray-label tiny">Or tap a letter</div>
      <div className="tray-grid letters">
        {LETTER_CHARS.map((ch, i) => { const a = letterArt(ch, colorAt(i)); return a && (
          <button key={ch} className="tray-art letter" title={ch} onClick={() => put({ kind: 'letter', id: ch, color: colorAt(i), where })}>
            <img src={a.src} alt={ch} style={{ imageRendering: 'pixelated', width: a.w * 3, height: a.h * 3 }} />
          </button>
        ); })}
      </div>
    </div>
  );
}

function ArtThumb({ a, onPick }: { a: ArtEntry; onPick: () => void }) {
  const src = useArtSrc(a.id);
  return (
    <button className="tray-art" onClick={onPick} title={a.name}>
      {src ? <img src={src} alt={a.name} style={a.pixel ? { imageRendering: 'pixelated' } : undefined} /> : <span className="pf-blank" />}
      {a.group === 'imported' && <span className="tray-x" role="button" aria-label={`Remove ${a.name}`} onClick={(e) => { e.stopPropagation(); if (window.confirm(`Remove "${a.name}" from your imported art? Pins using it will go blank.`)) removeImported(a.id); }}>×</span>}
    </button>
  );
}

export function PinTray({ target, onClose }: { target?: string; onClose?: () => void }) {
  const [tab, setTab] = useState<'art' | 'museum' | 'stickers' | 'letters'>('art');
  const owned = useDbQuery(() => ownedItems(), []);
  const frames = useDbQuery(() => availableFrames(), []);
  const [frame, setFrame] = useState(frames[0] ?? 'polaroid');
  const art = useArtList();
  const mobile = useShell((s) => s.mobile);
  const file = useRef<HTMLInputElement>(null);
  const where = () => target ?? currentLocation();
  const stickers = SHOP.filter((i) => i.category === 'sticker' && owned.has(i.id));

  const put = (p: Parameters<typeof placePin>[0]) => {
    if (placePin(p)) return true;
    toast('That’s a lot of pins', 'Peel a few off first (select one and press Delete).', 'warning');
    return false;
  };
  const groups = (['yours', 'imported', 'rigby', 'scenes', 'pixel'] as const).map((g) => [g, art.filter((a) => a.group === g)] as const).filter(([, l]) => l.length);

  return (
    <div className="pin-tray" role="dialog" aria-label="Pin things up">
      <div className="tray-head">
        <strong className="pixel">Pin up</strong>
        <span className="tiny muted grow">onto {locationLabel(where())}</span>
        {onClose && <button className="w-ctl" onClick={onClose} aria-label="Close">✕</button>}
      </div>
      <div className="row" style={{ gap: 4 }}>
        <button className="chip" aria-pressed={tab === 'art'} onClick={() => setTab('art')}>Pictures</button>
        <button className="chip" aria-pressed={tab === 'museum'} onClick={() => setTab('museum')}>Museum</button>
        <button className="chip" aria-pressed={tab === 'letters'} onClick={() => setTab('letters')}>Letters</button>
        <button className="chip" aria-pressed={tab === 'stickers'} onClick={() => setTab('stickers')}>Stickers ({stickers.length})</button>
      </div>
      {tab === 'art' && <>
        <div className="tray-label tiny">Frame</div>
        <div className="tray-frames">
          {FRAMES.map((f) => {
            const has = frames.includes(f.id);
            return (
              <button key={f.id} className="tray-frame" aria-pressed={frame === f.id} disabled={!has} title={has ? f.name : `${f.name}: get it in the Cozy Store`} onClick={() => setFrame(f.id)}>
                <span className="tray-frame-prev"><PinFrame artId="scene:sunset" frame={f.id} width={44} /></span>
                <span className="tiny">{f.name}</span>
                {!has && <span className="tray-lock"><PixelIcon name="lock" size={12} /></span>}
              </button>
            );
          })}
        </div>
        <div className="tray-scroll">
          {groups.map(([g, list]) => (
            <div key={g}>
              <div className="tray-label tiny">{GROUP_LABEL[g]}</div>
              <div className="tray-grid">{list.map((a) => <ArtThumb key={a.id} a={a} onPick={() => put({ kind: 'art', id: a.id, frame, where: where(), caption: frame === 'polaroid' ? '' : undefined })} />)}</div>
            </div>
          ))}
          {!FOLDER_ART_COUNT && <p className="tiny muted">Tip: pictures you put in <code>materials/arts</code> show up here.</p>}
        </div>
        <input ref={file} type="file" accept="image/*" multiple hidden onChange={async (e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          for (const f of files) { try { await importArt(f); } catch { toast('Couldn’t read that picture', f.name, 'warning'); } }
          if (files.length) toast('Added to your art', 'It stays on this device only.', 'info');
        }} />
        <button className="btn sm" onClick={() => file.current?.click()}>Add your own art…</button>
      </>}
      {tab === 'museum' && <MuseumTab onSaved={(id) => put({ kind: 'art', id, frame, where: where(), caption: frame === 'polaroid' ? '' : undefined })} />}
      {tab === 'letters' && <LettersTab where={where()} put={put} />}
      {tab === 'stickers' && (
        <div className="tray-scroll">
          {stickers.length ? (
            <div className="tray-grid stickers">
              {stickers.map((s) => { const a = artFor('sticker', stickerArtId(s.id)); return a && (
                <button key={s.id} className="tray-art sticker" title={s.name} onClick={() => put({ kind: 'sticker', id: stickerArtId(s.id), where: where() })}>
                  <img src={a.src} alt={s.name} style={{ imageRendering: 'pixelated', width: a.w * 3, height: a.h * 3 }} />
                </button>
              ); })}
            </div>
          ) : <p className="small muted">No stickers yet.</p>}
          <button className="btn sm ghost" onClick={() => openApp('store', { tab: 'stickers' })}>Get stickers in the Cozy Store</button>
        </div>
      )}
      <p className="tiny muted" style={{ margin: 0 }}>{mobile
        ? 'Drag to move · tap one for its toolbar: rotate, resize, frame or colour, peel off · the round handle rotates freely'
        : 'Drag to move · round handle or Q/E to rotate · −/+ to resize · F changes a picture’s frame or a letter’s colour · Delete peels it off'}</p>
    </div>
  );
}
