// Small now-playing control for the top bar and phone dock (kept separate so the Music app stays lazy-loaded).
import { PixelIcon } from '@/components/PixelIcon';
import { Marquee } from '@/components/Marquee';
import { toast } from '@/components/ui';
import { openApp } from '@/stores/shellStore';
import { useSpotify, togglePlay } from './spotify';
import { useLocal, toggleLocal } from './localPlayer';

/** Which source the shared controls act on: Spotify if it has a track, otherwise local files. */
export function useActiveSource() {
  const sp = useSpotify((s) => s.now);
  const loc = useLocal((s) => (s.index >= 0 ? s.tracks[s.index] : null));
  const locPlaying = useLocal((s) => s.playing);
  if (loc && (locPlaying || !sp?.playing)) return 'local' as const;
  if (sp) return 'spotify' as const;
  return loc ? ('local' as const) : null;
}

export async function safely(fn: () => Promise<unknown>) {
  try { await fn(); } catch (e) { toast('Spotify', (e as Error).message, 'warning'); }
}

export function NowPlayingMini() {
  const src = useActiveSource();
  const sp = useSpotify((s) => s.now);
  const loc = useLocal((s) => (s.index >= 0 ? s.tracks[s.index] : null));
  const locPlaying = useLocal((s) => s.playing);
  if (!src) return null;
  const title = src === 'spotify' ? `${sp!.title} · ${sp!.artist}` : `${loc!.title}${loc!.artist ? ` · ${loc!.artist}` : ''}`;
  const playing = src === 'spotify' ? sp!.playing : locPlaying;
  return (
    <div className="np-mini" title={title}>
      <button className="tray-icon" aria-label={playing ? 'Pause music' : 'Play music'}
        onClick={() => (src === 'spotify' ? safely(togglePlay) : toggleLocal())}>
        <PixelIcon name={playing ? 'pause' : 'play'} size={16} />
      </button>
      <button className="np-mini-title small" onClick={() => openApp('music')}><Marquee text={title} on={playing && title.length > 20} /></button>
    </div>
  );
}

/** What is playing right now, from whichever source is active, including the album cover if there is one. */
export function useNowPlaying() {
  const src = useActiveSource();
  const sp = useSpotify((s) => s.now);
  const loc = useLocal((s) => (s.index >= 0 ? s.tracks[s.index] : null));
  const locPlaying = useLocal((s) => s.playing);
  const locArt = useLocal((s) => s.art);
  if (src === 'spotify' && sp) return { src, title: sp.title, artist: sp.artist, album: sp.album, playing: sp.playing, art: sp.art };
  if (src === 'local' && loc) return { src, title: loc.title, artist: loc.artist, album: '', playing: locPlaying, art: locArt };
  return { src: null, title: '', artist: '', album: '', playing: false, art: null as string | null };
}
