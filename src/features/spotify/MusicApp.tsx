// Music: Spotify (PKCE sign-in, built-in player or Spotify Connect), your own local files, and lyrics
// from .lrc files you provide. The mini player lives in NowPlayingMini.tsx.
import { useEffect, useMemo, useState } from 'react';
import { Cassette } from './Cassette';
import type { AppProps } from '@/app/registry';
import { PixelIcon } from '@/components/PixelIcon';
import { Tabs, Toggle, Field, Empty, toast } from '@/components/ui';
import { useSettings } from '@/stores/settingsStore';
import { isTauri } from '@/services/platform';
import { useActiveSource, safely } from './NowPlayingMini';
import {
  useSpotify, connect, disconnect, togglePlay, next, previous, seek, devices, transfer, myPlaylists, searchPlaylists,
  playContext, toSpotifyUri, canConnectHere, redirectUri, refreshNowPlaying, type Device, type Playlist,
} from './spotify';
import {
  useLocal, playIndex, toggleLocal, step, seekLocal, scanLocalFolder, pickLocalFiles, removeTrack, findLyrics, activeLine, musicFolder, type LyricLine,
} from './localPlayer';

type Tab = 'spotify' | 'local' | 'lyrics';
const mmss = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Live progress for Spotify: extrapolate between polls. */
function useSpotifyProgress() {
  const now = useSpotify((s) => s.now);
  const [, tick] = useState(0);
  useEffect(() => { if (!now?.playing) return; const t = setInterval(() => tick((n) => n + 1), 500); return () => clearInterval(t); }, [now?.playing]);
  if (!now) return 0;
  return Math.min(now.durationMs, now.progressMs + (now.playing ? Date.now() - now.at : 0));
}

// ---------------- shared bits ----------------
function Art({ src, size = 160 }: { src: string | null; size?: number }) {
  return src
    ? <img className="np-art" src={src} alt="Album art" width={size} height={size} />
    : <div className="np-art empty" style={{ width: size, height: size }}><PixelIcon name="music" size={Math.round(size / 3)} /></div>;
}

function Scrubber({ pos, dur, onSeek, label }: { pos: number; dur: number; onSeek: (v: number) => void; label: string }) {
  return (
    <div className="row" style={{ gap: 8 }}>
      <span className="tiny lcd">{mmss(pos)}</span>
      <input type="range" className="grow" min={0} max={Math.max(1, dur)} value={Math.min(pos, dur)} aria-label={label}
        onChange={(e) => onSeek(+e.target.value)} />
      <span className="tiny lcd">{mmss(dur)}</span>
    </div>
  );
}

function VolumeRow() {
  const audio = useSettings((s) => s.settings.audio);
  const update = useSettings((s) => s.update);
  return (
    <div className="row" style={{ gap: 8 }}>
      <button className="btn sm ghost" aria-label={audio.muted ? 'Unmute' : 'Mute'} onClick={() => update({ audio: { muted: !audio.muted } })}>
        <PixelIcon name="volume" size={16} />{audio.muted && <span className="tiny">muted</span>}
      </button>
      <input type="range" className="grow" min={0} max={1} step={0.05} value={audio.music} aria-label="Music volume"
        onChange={(e) => update({ audio: { music: +e.target.value, muted: false } })} />
    </div>
  );
}

// ---------------- Spotify tab ----------------
function SpotifyTab() {
  const skin = useSettings((x) => x.settings.playerSkin);
  const { status, error, user, now, sdkDeviceId, sdkError } = useSpotify();
  const spotifyCfg = useSettings((s) => s.settings.spotify);
  const music = useSettings((s) => s.settings.music);
  const update = useSettings((s) => s.update);
  const progress = useSpotifyProgress();
  const [devs, setDevs] = useState<Device[] | null>(null);
  const [lists, setLists] = useState<Playlist[] | null>(null);
  const [q, setQ] = useState('');
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const can = canConnectHere();

  useEffect(() => {
    if (status !== 'connected') return;
    void refreshNowPlaying();
    safely(async () => { setLists(await myPlaylists()); });
  }, [status]);

  if (status !== 'connected') {
    return (
      <div className="col" style={{ padding: 16, gap: 12 }}>
        <Empty title="Connect Spotify" icon={<PixelIcon name="music" size={40} />}>
          Background music for study sessions plays from your own Spotify account. Rigby’s Review signs in with Spotify's
          secure PKCE flow: your password never touches this app and no client secret is stored.
        </Empty>
        {status === 'unconfigured' || !spotifyCfg.clientId ? (
          <div className="card col" style={{ gap: 8 }}>
            <strong>One-time setup</strong>
            <ol className="small" style={{ margin: 0, paddingLeft: 18 }}>
              <li>Create an app at developer.spotify.com/dashboard (choose "Web API" and "Web Playback SDK").</li>
              <li>Add this Redirect URI: <code>{redirectUri()}</code></li>
              <li>Paste the app's Client ID below. (Never paste a client secret; it isn't needed.)</li>
            </ol>
            <Field label="Spotify Client ID">
              <input className="input" placeholder="e.g. 1a2b3c…" defaultValue={spotifyCfg.clientId}
                onBlur={(e) => update({ spotify: { clientId: e.target.value.trim() } })} />
            </Field>
          </div>
        ) : null}
        {error && <div className="feedback no small">{error}</div>}
        <button className="btn primary" disabled={!can.ok || status === 'connecting'} onClick={() => void connect()}>
          {status === 'connecting' ? 'Waiting for Spotify…' : 'Connect Spotify'}
        </button>
        {!can.ok && spotifyCfg.clientId && <small className="muted">{can.reason}</small>}
        <small className="muted">No Spotify? The Local files tab plays your own music offline.</small>
      </div>
    );
  }

  const loadDevices = () => safely(async () => setDevs(await devices()));
  const setStudy = (p: { uri: string; name: string }) => { update({ music: { studyPlaylistUri: p.uri, studyPlaylistName: p.name } }); toast('Study playlist set', p.name); };
  const shown = lists?.filter((p) => !q || p.name.toLowerCase().includes(q.toLowerCase())) ?? null;

  return (
    <div className="col" style={{ padding: 12, gap: 12, overflow: 'auto', height: '100%' }}>
      <div className="np-card">
        {skin === 'cassette' ? <Cassette playing={!!now?.playing} label={now?.title} size={13} /> : <Art src={now?.art ?? null} size={128} />}
        <div className="col grow" style={{ gap: 6, minWidth: 0 }}>
          <strong className="np-title">{now?.title ?? 'Nothing playing'}</strong>
          <span className="small muted ellipsis">{now ? `${now.artist} · ${now.album}` : 'Pick a playlist below or play something in Spotify.'}</span>
          {now && <Scrubber pos={progress} dur={now.durationMs} label="Seek" onSeek={(v) => safely(() => seek(v))} />}
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn sm" aria-label="Previous" onClick={() => safely(previous)}><PixelIcon name="prev" size={18} /></button>
            <button className="btn primary" aria-label={now?.playing ? 'Pause' : 'Play'} onClick={() => safely(togglePlay)}><PixelIcon name={now?.playing ? 'pause' : 'play'} size={20} /></button>
            <button className="btn sm" aria-label="Next" onClick={() => safely(next)}><PixelIcon name="next" size={18} /></button>
          </div>
          <span className="tiny muted">{now?.device ? `Playing on ${now.device}` : sdkDeviceId ? 'Built-in player ready' : 'Use a Spotify device below'}</span>
        </div>
      </div>
      {sdkDeviceId ? <VolumeRow /> : <small className="muted">Volume is set on the playing device.</small>}
      {sdkError && <div className="hint-bubble small">{sdkError}</div>}

      <section className="card col" style={{ gap: 8 }}>
        <div className="row between"><strong>Study session music</strong><span className="tiny muted">Signed in as {user?.name}{user?.premium ? ' · Premium' : ''}</span></div>
        <div className="small">Study playlist: <strong>{music.studyPlaylistName || 'none chosen'}</strong></div>
        <Toggle checked={music.autoPlayOnStudy} onChange={(v) => update({ music: { autoPlayOnStudy: v } })} label="Start the study playlist when a study timer starts" />
        <Toggle checked={music.pauseOnBreak} onChange={(v) => update({ music: { pauseOnBreak: v } })} label="Pause during breaks" />
        <div className="row">
          <input className="input grow" placeholder="Paste a Spotify playlist/album link" value={link} onChange={(e) => setLink(e.target.value)} />
          <button className="btn sm" onClick={() => {
            const uri = toSpotifyUri(link);
            if (!uri) { toast('Not a Spotify link', 'Paste an open.spotify.com or spotify: link.', 'warning'); return; }
            setStudy({ uri, name: uri.split(':')[1] + ' ' + uri.split(':')[2].slice(0, 6) }); setLink('');
          }}>Use</button>
        </div>
      </section>

      <section className="card col" style={{ gap: 8 }}>
        <div className="row between">
          <strong>Devices</strong>
          <button className="btn sm" onClick={loadDevices}>Refresh</button>
        </div>
        {devs === null && <small className="muted">Press Refresh to list your Spotify devices.</small>}
        {devs?.length === 0 && <small className="muted">No devices found. Open Spotify somewhere, or wait for the built-in player.</small>}
        {devs?.map((d) => (
          <div key={d.id} className="row between small">
            <span>{d.name} <span className="muted">({d.type})</span></span>
            {d.active ? <span className="chip">active</span> : <button className="btn sm" onClick={() => safely(async () => { await transfer(d.id); await loadDevices(); })}>Play here</button>}
          </div>
        ))}
      </section>

      <section className="card col" style={{ gap: 8 }}>
        <div className="row between"><strong>Playlists</strong>
          <div className="row">
            <input className="input" placeholder="Filter or search…" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 160 }} />
            <button className="btn sm" disabled={!q || busy} onClick={() => safely(async () => { setBusy(true); try { setLists(await searchPlaylists(q)); } finally { setBusy(false); } })}>Search Spotify</button>
            <button className="btn sm ghost" onClick={() => safely(async () => { setQ(''); setLists(await myPlaylists()); })}>Mine</button>
          </div>
        </div>
        {shown === null && <div className="loader" aria-label="Loading playlists" />}
        {shown?.length === 0 && <small className="muted">No playlists.</small>}
        <ul className="list">
          {shown?.map((p) => (
            <li key={p.id} className="list-item" style={{ cursor: 'default' }}>
              {p.image ? <img src={p.image} alt="" width={36} height={36} style={{ borderRadius: 4 }} /> : <PixelIcon name="music" size={28} />}
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="ellipsis">{p.name}</div>
                <div className="tiny muted">{p.tracks} tracks{p.owner ? ` · ${p.owner}` : ''}</div>
              </div>
              <button className="btn sm" onClick={() => safely(() => playContext(p.uri))}>Play</button>
              <button className="btn sm ghost" aria-pressed={music.studyPlaylistUri === p.uri} onClick={() => setStudy(p)}>
                {music.studyPlaylistUri === p.uri ? '★ Study' : 'Set for study'}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <div className="row end"><button className="btn sm ghost" onClick={() => void disconnect()}>Disconnect Spotify</button></div>
    </div>
  );
}

// ---------------- Local tab ----------------
function LocalTab() {
  const skin = useSettings((x) => x.settings.playerSkin);
  const { tracks, index, playing, position, duration, shuffle, repeat, error, set } = useLocal();
  const [folder, setFolder] = useState<string | null>(null);
  useEffect(() => { void musicFolder().then(setFolder); if (isTauri() && !tracks.length) void scanLocalFolder(); }, []); // eslint-disable-line
  const cur = index >= 0 ? tracks[index] : null;
  return (
    <div className="col" style={{ padding: 12, gap: 10, height: '100%', overflow: 'auto' }}>
      <div className="np-card">
        {skin === 'cassette' ? <Cassette playing={playing} label={cur?.title} size={11} /> : <Art src={null} size={96} />}
        <div className="col grow" style={{ gap: 6, minWidth: 0 }}>
          <strong className="np-title">{cur?.title ?? 'No track selected'}</strong>
          <span className="small muted ellipsis">{cur?.artist || (cur ? 'Unknown artist' : 'Add files to start')}</span>
          {cur && <Scrubber pos={position * 1000} dur={duration * 1000} label="Seek" onSeek={(v) => seekLocal(v / 1000)} />}
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn sm" aria-label="Previous" onClick={() => void step(-1)}><PixelIcon name="prev" size={18} /></button>
            <button className="btn primary" aria-label={playing ? 'Pause' : 'Play'} disabled={!tracks.length} onClick={toggleLocal}><PixelIcon name={playing ? 'pause' : 'play'} size={20} /></button>
            <button className="btn sm" aria-label="Next" onClick={() => void step(1)}><PixelIcon name="next" size={18} /></button>
            <button className="chip" aria-pressed={shuffle} onClick={() => set({ shuffle: !shuffle })}>Shuffle</button>
            <button className="chip" aria-pressed={repeat} onClick={() => set({ repeat: !repeat })}>Repeat</button>
          </div>
        </div>
      </div>
      <VolumeRow />
      {error && <div className="feedback no small">{error}</div>}
      <div className="row wrap">
        {isTauri() && <button className="btn sm" onClick={async () => toast('Music folder scanned', `${await scanLocalFolder()} track(s)`)}>Rescan music folder</button>}
        <button className="btn sm" onClick={async () => { const n = await pickLocalFiles(); if (n) toast('Added', `${n} track(s)`); }}>Add files…</button>
        {folder && <small className="muted ellipsis" title={folder}>Folder: {folder}</small>}
      </div>
      {!tracks.length
        ? <Empty title="No local music yet" icon={<PixelIcon name="folder" size={36} />}>
            {isTauri() ? 'Put .mp3/.ogg/.wav/.m4a files in the music folder above and press Rescan, or add files.' : 'Add audio files from your device. They stay on this device and are kept for this session.'}
          </Empty>
        : (
          <ul className="list">
            {tracks.map((t, i) => (
              <li key={t.id} className={`list-item ${i === index ? 'active' : ''}`} onDoubleClick={() => void playIndex(i)}>
                <button className="btn sm ghost" aria-label={`Play ${t.title}`} onClick={() => void playIndex(i)}><PixelIcon name={i === index && playing ? 'pause' : 'play'} size={14} /></button>
                <div className="grow" style={{ minWidth: 0 }}>
                  <div className="ellipsis">{t.title}</div>
                  {t.artist && <div className="tiny muted">{t.artist}</div>}
                </div>
                {!t.path && <button className="btn sm ghost" aria-label={`Remove ${t.title}`} onClick={() => removeTrack(t.id)}>✕</button>}
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}

// ---------------- Lyrics tab ----------------
function LyricsTab() {
  const src = useActiveSource();
  const sp = useSpotify((s) => s.now);
  const loc = useLocal((s) => (s.index >= 0 ? s.tracks[s.index] : null));
  const locPos = useLocal((s) => s.position);
  const lyricCount = useLocal((s) => s.lyricFiles.size);
  const spPos = useSpotifyProgress();
  const artist = src === 'spotify' ? sp?.artist ?? '' : loc?.artist ?? '';
  const title = src === 'spotify' ? sp?.title ?? '' : loc?.title ?? '';
  const [lines, setLines] = useState<LyricLine[] | null | 'loading'>(null);
  useEffect(() => {
    if (!title) { setLines(null); return; }
    setLines('loading');
    void findLyrics(artist, title).then(setLines);
  }, [artist, title, lyricCount]);
  const sec = src === 'spotify' ? spPos / 1000 : locPos;
  const active = useMemo(() => (Array.isArray(lines) ? activeLine(lines, sec) : -1), [lines, sec]);
  useEffect(() => { document.getElementById(`lyr-${active}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [active]);

  if (!title) return <Empty title="Nothing playing">Play a song to see its lyrics.</Empty>;
  return (
    <div className="col" style={{ padding: 12, gap: 8, height: '100%' }}>
      <div><strong>{title}</strong> <span className="muted small">{artist}</span></div>
      {lines === 'loading' && <div className="loader" />}
      {lines === null && (
        <div className="card small col" style={{ gap: 6 }}>
          <span>No lyrics file for this song.</span>
          <span className="muted">Rigby’s Review only shows lyrics you provide. Add a file named <code>{(artist.split(',')[0] || 'Artist').trim()} - {title}.lrc</code> (or .txt)
            {isTauri() ? ' to the music folder and rescan in Local files' : ' using Local files → Add files'}.</span>
          <div><button className="btn sm" onClick={async () => { await pickLocalFiles(); }}>Add lyrics file…</button></div>
        </div>
      )}
      {Array.isArray(lines) && (
        <div className="lyrics grow" aria-live="off">
          {lines.map((l, i) => <p key={i} id={`lyr-${i}`} className={i === active ? 'on' : ''}>{l.text || '♪'}</p>)}
        </div>
      )}
    </div>
  );
}

export default function MusicApp(_: AppProps) {
  const [tab, setTab] = useState<Tab>('spotify');
  const skin = useSettings((s) => s.settings.playerSkin);
  return (
    <div className={`col music-app skin-${skin}`} style={{ height: '100%', gap: 0 }}>
      <div style={{ padding: '8px 8px 0' }}>
        <Tabs<Tab> tabs={[{ id: 'spotify', label: 'Spotify' }, { id: 'local', label: 'Local files' }, { id: 'lyrics', label: 'Lyrics' }]} value={tab} onChange={setTab} />
      </div>
      <div className="grow" style={{ minHeight: 0 }}>
        {tab === 'spotify' && <SpotifyTab />}
        {tab === 'local' && <LocalTab />}
        {tab === 'lyrics' && <LyricsTab />}
      </div>
    </div>
  );
}
