// The floating music player: it stays on top of every page (board, study pages, apps), you can drag it
// anywhere, and it remembers where you left it. A tiny vinyl spins beside the title while music plays.
// Size, opacity, expanded controls and "hide when idle" are set from the gear menu or Settings › Audio.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Cassette } from './Cassette';
import { createPortal } from 'react-dom';
import { PixelIcon } from '@/components/PixelIcon';
import { Marquee } from '@/components/Marquee';
export { Marquee };
import { openApp, useShell } from '@/stores/shellStore';
import { WIDGETS, widgetPage, isGamePage } from '@/features/board/boardConfig';
import { useSettings } from '@/stores/settingsStore';
import { useNow } from '@/hooks/useDb';
import { play as sfx } from '@/services/sound';
import { useSpotify, togglePlay, next as spNext, previous as spPrev, seek as spSeek } from './spotify';
import { useLocal, toggleLocal, step as localStep, seekLocal } from './localPlayer';
import { useActiveSource, safely } from './NowPlayingMini';

const MARGIN = 6;

function clock(sec: number) {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** A small record: grooves, a shine, and the album art (or a matcha label) in the middle. */
export function Vinyl({ spinning, art, size = 26 }: { spinning: boolean; art?: string | null; size?: number }) {
  return (
    <span className={`vinyl ${spinning ? 'spinning' : ''}`} style={size > 0 ? { width: size, height: size } : undefined} aria-hidden>
      <span className="vinyl-label" style={art ? { backgroundImage: `url("${art}")` } : undefined} />
    </span>
  );
}

export function FloatingPlayer() {
  const fp = useSettings((s) => s.settings.floatPlayer);
  const skin = useSettings((s) => s.settings.playerSkin);
  // a music widget (Now playing or Album) is on screen: on its board page, or in an open study page's side rail
  const board = useSettings((s) => s.settings.board);
  const focusApp = useShell((s) => s.focus?.appId ?? null);
  const page = useShell((s) => s.page);
  const mobile = useShell((s) => s.mobile);
  const gamePage = useShell((s) => !!s.focus && isGamePage(s.focus.appId));
  const here = focusApp ? `app:${focusApp}` : page;
  const widgetShowing = WIDGETS.some((w) => (w.id === 'music' || w.id === 'album') && !board.hidden.includes(w.id) && widgetPage(w, board.place) === here);
  const volume = useSettings((s) => s.settings.audio.music);
  const muted = useSettings((s) => s.settings.audio.muted);
  const update = useSettings((s) => s.update);
  const src = useActiveSource();
  const sp = useSpotify((s) => s.now);
  const status = useSpotify((s) => s.status);
  const loc = useLocal((s) => (s.index >= 0 ? s.tracks[s.index] : null));
  const locPlaying = useLocal((s) => s.playing);
  const locPos = useLocal((s) => s.position);
  const locDur = useLocal((s) => s.duration);
  const locArt = useLocal((s) => s.art);
  const now = useNow(1000);

  const card = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; dx: number; dy: number; sx: number; sy: number; moved: boolean } | null>(null);
  const [live, setLive] = useState<{ x: number; y: number } | null>(null);
  const [menu, setMenu] = useState(false);
  const [, setVp] = useState(0);
  const [box, setBox] = useState({ w: 260, h: 64 });

  // keep it on screen when the window changes size
  useEffect(() => {
    const h = () => setVp((v) => v + 1);
    window.addEventListener('resize', h);
    return () => window.removeEventListener('resize', h);
  }, []);
  useLayoutEffect(() => {
    const el = card.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox((b) => (b.w === el.offsetWidth && b.h === el.offsetHeight ? b : { w: el.offsetWidth, h: el.offsetHeight })));
    ro.observe(el);
    return () => ro.disconnect();
  });

  const idle = !src;
  // on a phone the idle player would just cover the screen: it appears once music is loaded
  // games take the whole window, so an idle player would only cover the game
  if (!fp.show || widgetShowing || (idle && (fp.hideWhenIdle || mobile || gamePage))) return null;

  const title = src === 'spotify' ? sp!.title : src === 'local' ? loc!.title : 'Nothing playing';
  const artist = src === 'spotify' ? sp!.artist : src === 'local' ? loc!.artist || 'Unknown artist' : status === 'connected' ? 'Pick a playlist to study to' : 'Connect Spotify or play your own files';
  const playing = src === 'spotify' ? !!sp?.playing : src === 'local' ? locPlaying : false;
  const art = src === 'spotify' ? sp?.art ?? null : src === 'local' ? locArt : null;
  const dur = src === 'spotify' ? (sp?.durationMs ?? 0) / 1000 : locDur;
  const pos = src === 'spotify' && sp ? Math.min(dur, (sp.progressMs + (sp.playing ? now.getTime() - sp.at : 0)) / 1000) : locPos;

  // position: saved as fractions of the free space, so it lands in the same spot on any screen size
  const vw = window.innerWidth, vh = window.innerHeight;
  const freeW = Math.max(0, vw - box.w - MARGIN * 2), freeH = Math.max(0, vh - box.h - MARGIN * 2);
  const clampX = (x: number) => Math.min(Math.max(MARGIN, x), MARGIN + freeW);
  const clampY = (y: number) => Math.min(Math.max(MARGIN, y), MARGIN + freeH);
  // under an open page there is a free strip, where it covers none of the page's buttons
  const dock = vw < 760 ? 96 : focusApp ? 12 : 104;
  const saved = fp.x < 0 || fp.y < 0
    ? { x: MARGIN + 8, y: clampY(vh - box.h - dock) }
    : { x: MARGIN + fp.x * freeW, y: MARGIN + fp.y * freeH };
  const at = live ?? { x: clampX(saved.x), y: clampY(saved.y) };

  const savePos = (x: number, y: number) => update({ floatPlayer: { x: freeW ? (clampX(x) - MARGIN) / freeW : 0, y: freeH ? (clampY(y) - MARGIN) / freeH : 0 } });

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button, input, select, label, .fp-menu')) return;
    drag.current = { id: e.pointerId, dx: e.clientX - at.x, dy: e.clientY - at.y, sx: e.clientX, sy: e.clientY, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 4) return;
    d.moved = true;
    setLive({ x: clampX(e.clientX - d.dx), y: clampY(e.clientY - d.dy) });
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.id !== e.pointerId) return;
    if (d.moved && live) savePos(live.x, live.y);
    setLive(null);
  };
  // the grip can be moved with the arrow keys too
  const onGripKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 48 : 16;
    const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const m = delta[e.key];
    if (!m) return;
    e.preventDefault();
    savePos(at.x + m[0], at.y + m[1]);
  };

  const toggle = () => (src === 'spotify' ? safely(togglePlay) : src === 'local' ? toggleLocal() : openApp('music'));
  const prev = () => (src === 'spotify' ? safely(spPrev) : void localStep(-1));
  const nextT = () => (src === 'spotify' ? safely(spNext) : void localStep(1));
  const seekTo = (sec: number) => (src === 'spotify' ? safely(() => spSeek(sec * 1000)) : seekLocal(sec));
  const vinylSize = fp.size === 'small' ? 20 : fp.size === 'large' ? 28 : 24;
  const coverSize = fp.size === 'small' ? 34 : fp.size === 'large' ? 56 : 44;

  return createPortal(
    <div ref={card} className={`float-player skin-${skin} size-${fp.size} ${fp.expanded ? 'expanded' : ''} ${live ? 'dragging' : ''} ${idle ? 'idle' : ''}`}
      style={{ left: at.x, top: at.y, opacity: live ? Math.max(0.85, fp.opacity) : fp.opacity }}
      role="region" aria-label="Music player"
      onPointerDown={mobile ? undefined : onDown} onPointerMove={mobile ? undefined : onMove} onPointerUp={mobile ? undefined : onUp} onPointerCancel={mobile ? undefined : onUp}>
      <div className="fp-row">
        <button className="fp-grip" aria-label="Move the music player (arrow keys)" title="Drag to move · arrow keys work too" onKeyDown={onGripKey}
          onPointerDown={(e) => { if (e.button !== 0) return; drag.current = { id: e.pointerId, dx: e.clientX - at.x, dy: e.clientY - at.y, sx: e.clientX, sy: e.clientY, moved: false }; card.current?.setPointerCapture(e.pointerId); }}>
          <span aria-hidden>⠿</span>
        </button>
        <button className="fp-cover" onClick={() => openApp('music')} aria-label="Open Music" title="Open Music" style={skin === 'cassette' ? { height: coverSize } : { width: coverSize, height: coverSize }}>
          {skin === 'cassette' ? <Cassette playing={playing} label={idle ? undefined : title} size={Math.round(coverSize / 7)} />
            : art ? <img src={art} alt="" /> : <PixelIcon name="music" size={Math.round(coverSize * 0.5)} />}
        </button>
        <Vinyl spinning={playing} art={art} size={vinylSize} />
        <div className="fp-text" title={idle ? undefined : `${title} · ${artist}`}>
          <span className="fp-title"><Marquee text={title} on={playing && title.length > 18} /></span>
          {fp.size !== 'small' && <span className="fp-artist">{artist}</span>}
        </div>
        <div className="fp-controls">
          {!idle && <button className="fp-btn" onClick={prev} aria-label="Previous song" title="Previous song"><PixelIcon name="prev" size={16} /></button>}
          <button className="fp-btn main" onClick={toggle} aria-label={idle ? 'Choose music' : playing ? 'Pause' : 'Play'}><PixelIcon name={playing ? 'pause' : 'play'} size={16} /></button>
          {!idle && <button className="fp-btn" onClick={nextT} aria-label="Next song" title="Next song"><PixelIcon name="next" size={16} /></button>}
          <button className={`fp-btn ghost ${menu ? 'on' : ''}`} onClick={() => { sfx('click'); setMenu(!menu); }} aria-label="Player options" aria-expanded={menu}><PixelIcon name="settings" size={16} /></button>
        </div>
      </div>

      {fp.expanded && !idle && (
        <div className="fp-extra">
          <div className="fp-seek">
            <span className="tiny lcd">{clock(pos)}</span>
            <input type="range" min={0} max={Math.max(1, dur)} step={1} value={Math.min(pos, dur || 1)} aria-label="Seek"
              onChange={(e) => seekTo(+e.target.value)} disabled={!dur} />
            <span className="tiny lcd">{clock(dur)}</span>
          </div>
          <div className="fp-vol">
            <button className="fp-btn ghost" onClick={() => update({ audio: { muted: !muted } })} aria-label={muted ? 'Unmute' : 'Mute'} aria-pressed={muted}>
              <PixelIcon name="volume" size={16} />{muted && <span className="fp-muted" aria-hidden>✕</span>}
            </button>
            <input type="range" min={0} max={1} step={0.05} value={muted ? 0 : volume} aria-label="Music volume"
              onChange={(e) => update({ audio: { music: +e.target.value, muted: false } })} />
            <button className="fp-btn ghost" onClick={() => openApp('music')} aria-label="Open the Music app" title="Open Music"><PixelIcon name="music" size={16} /></button>
          </div>
        </div>
      )}

      {menu && (
        <div className="fp-menu" role="group" aria-label="Player options">
          <div className="fp-menu-row">
            <span className="tiny muted">Size</span>
            {(['small', 'medium', 'large'] as const).map((s) => (
              <button key={s} className="chip" aria-pressed={fp.size === s} onClick={() => update({ floatPlayer: { size: s } })}>{s[0].toUpperCase() + s.slice(1)}</button>
            ))}
          </div>
          <label className="fp-menu-row">
            <span className="tiny muted">See-through</span>
            <input type="range" min={0.4} max={1} step={0.05} value={fp.opacity} onChange={(e) => update({ floatPlayer: { opacity: +e.target.value } })} aria-label="Player opacity" />
          </label>
          <label className="fp-menu-row"><input type="checkbox" checked={fp.expanded} onChange={(e) => update({ floatPlayer: { expanded: e.target.checked } })} /> <span className="small">Show seek bar &amp; volume</span></label>
          <label className="fp-menu-row"><input type="checkbox" checked={fp.hideWhenIdle} onChange={(e) => update({ floatPlayer: { hideWhenIdle: e.target.checked } })} /> <span className="small">Hide when nothing is playing</span></label>
          <div className="fp-menu-row">
            <button className="btn sm ghost" onClick={() => { update({ floatPlayer: { x: -1, y: -1 } }); setMenu(false); }}>Reset spot</button>
            <button className="btn sm ghost" onClick={() => openApp('music')}>Open Music</button>
            <span className="grow" />
            <button className="btn sm" onClick={() => { setMenu(false); update({ floatPlayer: { show: false } }); }} title="Bring it back from the ♪ button in the top bar">Hide</button>
          </div>
        </div>
      )}
    </div>
  , document.body);
}
