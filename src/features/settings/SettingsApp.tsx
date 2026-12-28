// Settings: appearance, screen & controller, companion & dialogue, pet, audio & music, accessibility, study & minigames,
// files, profile, and data & backup (DataTab).
import { useEffect, useState } from 'react';
import type { AppProps } from '@/app/registry';
import { useSettings } from '@/stores/settingsStore';
import { THEMES } from '@/config/themes';
import { WALLPAPERS } from '@/layouts/Wallpaper';
import { MINIGAMES } from '@/config/minigames';
import { canUseTheme, ownedItems } from '@/services/rewards';
import { Toggle, Field, Group, toast } from '@/components/ui';
import { AddFilesButton } from '@/components/AddFiles';
import { PixelIcon } from '@/components/PixelIcon';
import { askToQuit, canQuit } from '@/services/quit';
import { openApp } from '@/stores/shellStore';
import { getProfile, setProfileName } from '@/database/repos/misc';
import { useDbQuery } from '@/hooks/useDb';
import { isTauri, pickFilesWeb } from '@/services/platform';
import { canPickFolder } from '@/features/importer/folder';
import { freshBoard } from '@/features/board/boardConfig';
import { SHORTCUTS } from '@/config/shortcuts';
import { fileToDataUrl } from '@/features/companion/customSprites';
import { resetSectionIntros } from '@/features/companion/sectionLines';
import { useCompanion } from '@/stores/companionStore';
import { redirectUri, useSpotify, disconnect } from '@/features/spotify/spotify';
import { speakChar, play } from '@/services/sound';
import { isFullscreen, setFullscreen } from '@/services/screen';
import { DataTab } from './DataTab';
import { Choice, Range, Section } from './parts';
import { SETTINGS_TABS, type SettingsTab } from './tabs';

// ---------------- tabs ----------------
function Appearance() {
  const s = useSettings((st) => st.settings);
  const update = useSettings((st) => st.update);
  const owned = ownedItems();
  const pickWallpaper = async () => {
    const [f] = await pickFilesWeb('image/*', false);
    if (!f) return;
    if (f.size > 6 * 1024 * 1024) { toast('Image too large', 'Pick an image under 6 MB.', 'warning'); return; }
    update({ wallpaper: 'custom', customWallpaper: await fileToDataUrl(f) });
  };
  return (
    <>
      <Section title="Theme">
        <div className="theme-grid">
          {[...THEMES, ...s.customThemes.map((c) => ({ id: c.id, name: c.name, description: 'Custom theme', tokens: c.tokens as any, unlockItem: undefined }))].map((t) => {
            const ok = canUseTheme(t.id);
            return (
              <button key={t.id} className="theme-card" aria-pressed={s.theme === t.id} disabled={!ok} onClick={() => update({ theme: t.id })}
                title={ok ? t.description : 'Unlock this theme in the Rewards shop'}>
                <span className="theme-swatches">{['primary', 'primaryDark', 'highlight', 'bg', 'accent'].map((k) => <span key={k} style={{ background: t.tokens[k] }} />)}</span>
                <span className="small">{t.name}</span>
                {!ok && <span className="tiny muted">Shop item</span>}
              </button>
            );
          })}
        </div>
      </Section>
      <Section title="Wallpaper">
        <div className="row wrap">
          {WALLPAPERS.map((w) => {
            const ok = !w.item || owned.has(w.item);
            return <button key={w.id} className="chip" aria-pressed={s.wallpaper === w.id} disabled={!ok} title={ok ? '' : 'Unlock in the Rewards shop'} onClick={() => update({ wallpaper: w.id })}>{w.name}</button>;
          })}
          <button className="chip" aria-pressed={s.wallpaper === 'custom'} onClick={pickWallpaper}>Your image…</button>
        </div>
      </Section>
      <Section title="Board & widgets">
        <Group label="Widget tabs"><Choice value={s.windowStyle} onPick={(v) => update({ windowStyle: v })} options={[{ id: 'classic', label: 'Classic' }, { id: 'lace', label: 'Lace' }, { id: 'glossy', label: 'Glossy' }]} /></Group>
        <Group label="Icon tiles"><Choice value={s.iconStyle} onPick={(v) => update({ iconStyle: v })} options={[{ id: 'plain', label: 'Plain' }, { id: 'round', label: 'Round' }, { id: 'sticker', label: 'Sticker' }]} /></Group>
        <Group label="Cursor"><Choice value={s.cursor} onPick={(v) => update({ cursor: v })} options={[{ id: 'default', label: 'Normal' }, { id: 'leaf', label: 'Leaf' }, { id: 'pencil', label: 'Pencil' }]} /></Group>
        <Toggle checked={s.board.compact} onChange={(v) => update({ board: { compact: v } })} label="Compact board (smaller widgets)" />
        <div className="row wrap">
          <button className="btn sm" onClick={() => { update({ board: freshBoard(s.board) }); toast('The board is back to how it started'); }}>Show all widgets in their first order</button>
          <small className="muted">Tip: press Arrange in the top bar to reorder or hide widgets.</small>
        </div>
      </Section>
    </>
  );
}

function ScreenTab() {
  const s = useSettings((st) => st.settings);
  const update = useSettings((st) => st.update);
  const [full, setFull] = useState<boolean>(s.screen.fullscreen);
  useEffect(() => {
    void isFullscreen().then(setFull);
    const h = () => void isFullscreen().then(setFull);
    document.addEventListener('fullscreenchange', h);
    window.addEventListener('resize', h);
    return () => { document.removeEventListener('fullscreenchange', h); window.removeEventListener('resize', h); };
  }, []);
  return (
    <>
      <Section title="Screen" hint="Press F11 any time to switch fullscreen on or off.">
        <Toggle checked={full} onChange={async (v) => setFull(await setFullscreen(v))} label="Fullscreen" />
        {isTauri() && <small className="muted">The desktop app remembers this and opens fullscreen next time.</small>}
        <Range label="Interface scale" value={s.uiScale} min={0.8} max={1.5} step={0.05} onChange={(v) => update({ uiScale: v })} fmt={(v) => `${Math.round(v * 100)}%`} />
        <Range label="Text size" value={s.fontSize} min={12} max={22} step={1} onChange={(v) => update({ fontSize: v })} fmt={(v) => `${v}px`} />
        <Toggle checked={s.board.compact} onChange={(v) => update({ board: { compact: v } })} label="Compact board (smaller widgets, fits more on screen)" />
      </Section>
      <Section title="Controller" hint="Plug in or pair an Xbox, PlayStation or Switch Pro controller and press any button.">
        <Toggle checked={s.controller.enabled} onChange={(v) => update({ controller: { enabled: v } })} label="Use a controller" />
        <Toggle checked={s.controller.vibration} onChange={(v) => update({ controller: { vibration: v } })} label="Rumble when it connects" />
        <table className="table small">
          <tbody>
            <tr><td>D-pad / left stick</td><td>Move between buttons and widgets</td></tr>
            <tr><td>A (✕ on PlayStation)</td><td>Press / select</td></tr>
            <tr><td>B (○)</td><td>Back: close a dialog or the open app</td></tr>
            <tr><td>LB / RB</td><td>Previous / next tab in an app, or board section</td></tr>
            <tr><td>Right stick</td><td>Scroll</td></tr>
            <tr><td>Start / Options</td><td>Open Settings</td></tr>
            <tr><td>View / Share</td><td>Back to the board</td></tr>
          </tbody>
        </table>
      </Section>
    </>
  );
}

function CompanionTab() {
  const d = useSettings((st) => st.settings.dialogue);
  const c = useSettings((st) => st.settings.companion);
  const update = useSettings((st) => st.update);
  const sample = () => { const text = 'Hello there!'; [...text].forEach((ch, i) => setTimeout(() => speakChar(ch, { pitch: d.voicePitch }), i * (1000 / d.speed))); };
  return (
    <>
      <Section title="Companion">
        <Field label="Name"><input className="input" defaultValue={c.name} maxLength={24} onBlur={(e) => update({ companion: { name: e.target.value.trim() || 'Rigby' } })} /></Field>
        <Toggle checked={d.showCompanion} onChange={(v) => update({ dialogue: { showCompanion: v } })} label="Show the companion on the board and in study scenes" />
        <Toggle checked={d.animations} onChange={(v) => update({ dialogue: { animations: v } })} label="Expression motion (bounces, tilts)" />
        <Toggle checked={d.evilLaughs} onChange={(v) => update({ dialogue: { evilLaughs: v } })} label="Occasional evil laugh (uses your evil-laugh clip)" />
        <Toggle checked={d.idleChatter} onChange={(v) => update({ dialogue: { idleChatter: v } })} label="Fun facts and silly jokes on the main board" />
        <Toggle checked={d.sectionTips} onChange={(v) => update({ dialogue: { sectionTips: v } })} label="Tips and guides in each page (an intro the first time, tips when it's quiet)" />
        <Toggle checked={d.lessonHighlights} onChange={(v) => update({ dialogue: { lessonHighlights: v } })} label="Highlight key terms and important lines in lessons" />
        <div className="row wrap">
          <button className="btn sm" onClick={() => { resetSectionIntros(); toast('Intros reset', `${c.name} will introduce each page again the next time you open it.`); }}>Replay page intros</button>
          <button className="btn sm" onClick={() => useCompanion.getState().openGuide()}>Ask {c.name} about a feature…</button>
        </div>
        <div><button className="btn sm" onClick={() => openApp('companion')}>Expressions, custom sprites & history…</button></div>
      </Section>
      <Section title="Dialogue">
        <Toggle checked={d.instant} onChange={(v) => update({ dialogue: { instant: v } })} label="Show text instantly (no typewriter)" />
        <Range label="Text speed" value={d.speed} min={10} max={120} step={5} onChange={(v) => update({ dialogue: { speed: v } })} fmt={(v) => `${v} chars/s`} />
        <Toggle checked={d.autoAdvance} onChange={(v) => update({ dialogue: { autoAdvance: v } })} label="Auto-advance lines" />
        {d.autoAdvance && <Range label="Auto-advance delay" value={d.autoAdvanceDelay} min={1} max={8} step={0.5} onChange={(v) => update({ dialogue: { autoAdvanceDelay: v } })} fmt={(v) => `${v}s`} />}
      </Section>
      <Section title="Voice" hint="An Animalese-style babble plays while text types out, so it feels like the companion is talking.">
        <Toggle checked={d.voice} onChange={(v) => update({ dialogue: { voice: v } })} label="Talking sound" />
        <Range label="Voice pitch" value={d.voicePitch} min={0.6} max={1.6} step={0.05} onChange={(v) => update({ dialogue: { voicePitch: v } })} fmt={(v) => v.toFixed(2)} />
        <div><button className="btn sm" onClick={sample} disabled={!d.voice}>Preview voice</button></div>
      </Section>
    </>
  );
}

function PetTab() {
  const p = useSettings((st) => st.settings.pet);
  const update = useSettings((st) => st.update);
  return (
    <Section title="Pet" hint="Your cat walks along the bottom of the screen, climbs her cat tree, naps in her bed and plays with toys you put outside the Cozy room. Click her for a heart.">
      <Toggle checked={p.enabled} onChange={(v) => update({ pet: { enabled: v } })} label="Show the pet" />
      <Range label="Walking speed" value={p.speed} min={0.4} max={2} step={0.1} onChange={(v) => update({ pet: { speed: v } })} fmt={(v) => `${v.toFixed(1)}×`} />
      <Range label="Size" value={p.size} min={0.5} max={1.6} step={0.1} onChange={(v) => update({ pet: { size: v } })} fmt={(v) => `${Math.round(v * 100)}%`} />
      <Toggle checked={p.clickThrough} onChange={(v) => update({ pet: { clickThrough: v } })} label="Let clicks pass through the pet" />
      <div><button className="btn sm" onClick={() => openApp('store')}>Toys & furniture in the Cozy Store…</button></div>
    </Section>
  );
}

function AudioTab() {
  const a = useSettings((st) => st.settings.audio);
  const m = useSettings((st) => st.settings.music);
  const sp = useSettings((st) => st.settings.spotify);
  const fp = useSettings((st) => st.settings.floatPlayer);
  const update = useSettings((st) => st.update);
  const status = useSpotify((s) => s.status);
  const user = useSpotify((s) => s.user);
  return (
    <>
      <Section title="Volume">
        <Toggle checked={a.muted} onChange={(v) => update({ audio: { muted: v } })} label="Mute everything" />
        <Range label="Music" value={a.music} min={0} max={1} step={0.05} onChange={(v) => update({ audio: { music: v } })} fmt={(v) => `${Math.round(v * 100)}%`} />
        <Range label="Sound effects & voice" value={a.sfx} min={0} max={1} step={0.05} onChange={(v) => { update({ audio: { sfx: v } }); play('click'); }} fmt={(v) => `${Math.round(v * 100)}%`} />
        <Group label="Sound pack"><Choice value={a.soundPack} onPick={(v) => { update({ audio: { soundPack: v } }); setTimeout(() => play('correct'), 50); }} options={[{ id: 'soft', label: 'Soft' }, { id: 'chime', label: 'Chime' }, { id: 'chip', label: 'Chip' }]} /></Group>
      </Section>
      <Section title="Floating music player" hint="A small player that follows you onto every page. Drag it anywhere; it remembers the spot.">
        <Toggle checked={fp.show} onChange={(v) => update({ floatPlayer: { show: v } })} label="Show the floating player" />
        <Group label="Size"><Choice value={fp.size} onPick={(v) => update({ floatPlayer: { size: v } })} options={[{ id: 'small', label: 'Small' }, { id: 'medium', label: 'Medium' }, { id: 'large', label: 'Large' }]} /></Group>
        <Range label="Opacity" value={fp.opacity} min={0.4} max={1} step={0.05} onChange={(v) => update({ floatPlayer: { opacity: v } })} fmt={(v) => `${Math.round(v * 100)}%`} />
        <Toggle checked={fp.expanded} onChange={(v) => update({ floatPlayer: { expanded: v } })} label="Show seek bar and volume" />
        <Toggle checked={fp.hideWhenIdle} onChange={(v) => update({ floatPlayer: { hideWhenIdle: v } })} label="Hide it when nothing is playing" />
        <div><button className="btn sm ghost" onClick={() => update({ floatPlayer: { x: -1, y: -1, show: true } })}>Put it back in the corner</button></div>
      </Section>
      <Section title="Background music (Spotify)" hint="Study music comes from your Spotify account. Sign-in uses PKCE: no password or client secret is ever stored in Rigby’s Review; tokens stay in this device's secure storage.">
        <Field label="Spotify Client ID" hint={<>Create an app at developer.spotify.com and add the redirect URI <code>{redirectUri()}</code>.</>}>
          <input className="input" defaultValue={sp.clientId} placeholder="Client ID (not the secret)" onBlur={(e) => update({ spotify: { clientId: e.target.value.trim() } })} />
        </Field>
        <Field label="Redirect URI override (optional)">
          <input className="input" defaultValue={sp.redirectUri} placeholder={redirectUri()} onBlur={(e) => update({ spotify: { redirectUri: e.target.value.trim() } })} />
        </Field>
        <div className="row">
          <span className="small">Status: <strong>{status === 'connected' ? `connected as ${user?.name}` : status}</strong></span>
          <span className="grow" />
          <button className="btn sm" onClick={() => openApp('music')}>Open Music</button>
          {status === 'connected' && <button className="btn sm ghost" onClick={() => void disconnect()}>Disconnect</button>}
        </div>
        <Toggle checked={m.autoPlayOnStudy} onChange={(v) => update({ music: { autoPlayOnStudy: v } })} label={`Play the study playlist when a study timer starts${m.studyPlaylistName ? ` (${m.studyPlaylistName})` : ''}`} />
        <Toggle checked={m.pauseOnBreak} onChange={(v) => update({ music: { pauseOnBreak: v } })} label="Pause music during breaks" />
        <small className="muted">Lyrics are shown only from .lrc/.txt files you add yourself; Rigby’s Review never downloads lyrics.</small>
      </Section>
    </>
  );
}

function A11yTab() {
  const a = useSettings((st) => st.settings.a11y);
  const update = useSettings((st) => st.update);
  return (
    <>
    <Section title="Accessibility">
      <Toggle checked={a.highContrast} onChange={(v) => update({ a11y: { highContrast: v } })} label="High contrast" />
      <Toggle checked={a.reducedMotion} onChange={(v) => update({ a11y: { reducedMotion: v } })} label="Reduce motion (no animations, pet sits still)" />
      <Toggle checked={a.touchMode} onChange={(v) => update({ a11y: { touchMode: v } })} label="Touch mode (bigger targets, single-tap to open)" />
      <Toggle checked={a.focusRings} onChange={(v) => update({ a11y: { focusRings: v } })} label="Always show keyboard focus rings" />
      <Field label="Colour vision">
        <select className="input" value={a.colorblind} onChange={(e) => update({ a11y: { colorblind: e.target.value as typeof a.colorblind } })}>
          <option value="none">Standard</option>
          <option value="deuteranopia">Deuteranopia-friendly</option>
          <option value="protanopia">Protanopia-friendly</option>
          <option value="tritanopia">Tritanopia-friendly</option>
        </select>
      </Field>
    </Section>
    <Section title="Keyboard">
      {SHORTCUTS.map((g) => (
        <table key={g.where} className="table small keys">
          <caption>{g.where}</caption>
          <tbody>{g.keys.map(([k, what]) => <tr key={k}><td>{k.split(' ').map((x, i) => (x === 'or' || x === '+' || x === 'to' ? <span key={i} className="muted"> {x} </span> : <kbd key={i}>{x}</kbd>))}</td><td>{what}</td></tr>)}</tbody>
        </table>
      ))}
    </Section>
    </>
  );
}

function StudyTab() {
  const s = useSettings((st) => st.settings.study);
  const g = useSettings((st) => st.settings.minigames);
  const update = useSettings((st) => st.update);
  return (
    <>
      <Section title="Study time">
        <Range label="Daily goal" value={s.dailyGoalMinutes} min={10} max={360} step={5} onChange={(v) => update({ study: { dailyGoalMinutes: v } })} fmt={(v) => `${v} min`} />
        <Range label="Pause the timer after no activity for" value={s.idleTimeoutSec} min={30} max={900} step={30} onChange={(v) => update({ study: { idleTimeoutSec: v } })} fmt={(v) => `${Math.round(v / 60 * 10) / 10} min`} />
        <Range label="Pomodoro focus" value={s.pomodoroWork} min={10} max={90} step={5} onChange={(v) => update({ study: { pomodoroWork: v } })} fmt={(v) => `${v} min`} />
        <Range label="Pomodoro break" value={s.pomodoroBreak} min={2} max={30} step={1} onChange={(v) => update({ study: { pomodoroBreak: v } })} fmt={(v) => `${v} min`} />
      </Section>
      <Section title="Minigame unlocks" hint="Minigames unlock after this much active study time today.">
        <Toggle checked={g.requireStudy} onChange={(v) => update({ minigames: { requireStudy: v } })} label="Require study time to unlock minigames" />
        {MINIGAMES.map((m) => (
          <Range key={m.id} label={m.name} value={g.unlockMinutes[m.id] ?? m.defaultUnlockMinutes} min={0} max={180} step={5}
            onChange={(v) => update({ minigames: { unlockMinutes: { ...g.unlockMinutes, [m.id]: v } } })} fmt={(v) => (v ? `${v} min` : 'always open')} />
        ))}
      </Section>
    </>
  );
}

function FilesTab() {
  const r = useSettings((st) => st.settings.references);
  const update = useSettings((st) => st.update);
  return (
    <>
      <Section title="Reading your files" hint="Everything is read on this device. Nothing is sent anywhere.">
        <Toggle checked={r.ocr} onChange={(v) => update({ references: { ocr: v } })} label="Read text in pictures" />
        <small className="muted">For scans, photos and slides that are really pictures. It takes a few seconds per page, and handwriting is usually too hard to read.</small>
      </Section>
      {canPickFolder() && (
        <Section title="Watched folder" hint="Files you put in this folder become reviewers by themselves. You choose the folder in My Files.">
          <Toggle checked={r.autoScan} onChange={(v) => update({ references: { autoScan: v } })} label="Look for new files whenever the app starts" />
        </Section>
      )}
      <div className="row wrap"><AddFilesButton /><button className="btn" onClick={() => openApp('library')}>Open My Files</button></div>
    </>
  );
}

function ProfileTab() {
  const profile = useDbQuery(() => getProfile(), []);
  if (!profile) return null;
  return (
    <Section title="Profile">
      <Field label="Your name"><input className="input" defaultValue={profile.name} maxLength={40} onBlur={(e) => setProfileName(e.target.value)} /></Field>
      <div className="small muted">Studying since {new Date(profile.created_at).toLocaleDateString()} · {profile.xp} XP · {profile.coins} coins</div>
    </Section>
  );
}

export default function SettingsApp({ win }: AppProps) {
  const initial = win.props?.tab as SettingsTab;
  const [tab, setTab] = useState<SettingsTab>(SETTINGS_TABS.some((t) => t.id === initial) ? initial : 'appearance');
  return (
    <div className="settings-app">
      <nav className="settings-nav" aria-label="Settings sections">
        {SETTINGS_TABS.map((t) => (
          <button key={t.id} className="settings-nav-item" aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
            <PixelIcon name={t.icon} size={18} /><span>{t.label}</span>
          </button>
        ))}
        {canQuit() && <button className="settings-nav-item settings-quit" onClick={() => { void askToQuit(); }}><PixelIcon name="close" size={18} /><span>Quit to desktop</span></button>}
      </nav>
      <div className="settings-body">
        {tab === 'appearance' && <Appearance />}
        {tab === 'screen' && <ScreenTab />}
        {tab === 'companion' && <CompanionTab />}
        {tab === 'pet' && <PetTab />}
        {tab === 'audio' && <AudioTab />}
        {tab === 'a11y' && <A11yTab />}
        {tab === 'study' && <StudyTab />}
        {tab === 'files' && <FilesTab />}
        {tab === 'profile' && <ProfileTab />}
        {tab === 'data' && <DataTab />}
      </div>
    </div>
  );
}
