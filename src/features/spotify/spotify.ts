// Spotify integration: Authorization Code with PKCE (no client secret anywhere), tokens kept in the
// platform secret store, Web Playback SDK when it can run, Spotify Connect remote control otherwise.
// Everything degrades gracefully: with no client ID, no network or no Premium the rest of the app is
// unaffected and the Music app explains what is missing.
import { create } from 'zustand';
import { getStorage } from '@/database/db';
import { getSettings, useSettings } from '@/stores/settingsStore';
import { on, emit } from '@/services/events';
import { desktop, isTauri, isCapacitor } from '@/services/platform';

const AUTH_URL = 'https://accounts.spotify.com/authorize';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const API = 'https://api.spotify.com/v1';
const SECRET_KEY = 'spotify.tokens';
export const LOOPBACK_PORT = 43821;
/** Phone (Android): Spotify sends the sign-in back to the app through this link (see AndroidManifest). */
export const MOBILE_REDIRECT = 'com.studyverse.app://callback';
const SCOPES = [
  'streaming', 'user-read-email', 'user-read-private',
  'user-read-playback-state', 'user-modify-playback-state', 'user-read-currently-playing',
  'playlist-read-private', 'playlist-read-collaborative',
].join(' ');

interface Tokens { access: string; refresh: string; expiresAt: number }

export interface NowPlaying {
  uri: string; title: string; artist: string; album: string; art: string | null;
  durationMs: number; progressMs: number; playing: boolean; at: number; device: string | null;
}
export interface Device { id: string; name: string; type: string; active: boolean; volume: number | null }
export interface Playlist { uri: string; id: string; name: string; tracks: number; image: string | null; owner: string }

export type SpotifyStatus = 'unconfigured' | 'disconnected' | 'connecting' | 'connected' | 'error';

interface SpotifyState {
  status: SpotifyStatus;
  error: string | null;
  user: { name: string; premium: boolean } | null;
  sdkDeviceId: string | null;
  sdkError: string | null;
  now: NowPlaying | null;
  autoStarted: boolean;   // playback started by a study session (so we may pause it later)
  set: (p: Partial<SpotifyState>) => void;
}

export const useSpotify = create<SpotifyState>((set) => ({
  status: 'disconnected', error: null, user: null, sdkDeviceId: null, sdkError: null, now: null, autoStarted: false,
  set: (p) => set(p),
}));
const st = () => useSpotify.getState();

// ---------- configuration ----------
export function clientId(): string { return getSettings().spotify.clientId.trim(); }
const isWeb = () => !isTauri() && !isCapacitor();
/** this page's own /callback address (Spotify only accepts loopback IPs, not "localhost", for http) */
const webCallback = () => `${location.protocol}//${location.host.replace(/^localhost/, '127.0.0.1')}${import.meta.env.BASE_URL ?? '/'}callback`;
export function redirectUri(): string {
  const custom = getSettings().spotify.redirectUri.trim();
  // In a browser the sign-in must come back to the page you're on, so a saved address for another one
  // (say, the PC's 127.0.0.1 address while you're on your phone) is skipped.
  if (custom && (!isWeb() || sameOrigin(custom, webCallback()))) return custom;
  if (isTauri()) return `http://127.0.0.1:${LOOPBACK_PORT}/callback`;
  if (isCapacitor()) return MOBILE_REDIRECT;
  return webCallback();
}
function sameOrigin(a: string, b: string): boolean {
  try { return new URL(a).origin === new URL(b).origin; } catch { return false; }
}
export function canConnectHere(): { ok: boolean; reason?: string } {
  if (!clientId()) return { ok: false, reason: 'Add your Spotify app Client ID in Settings › Audio & music first.' };
  // Browsers only allow the secure sign-in (and Spotify only accepts it) on https pages or on this computer itself.
  if (isWeb() && !window.isSecureContext) {
    return { ok: false, reason: 'Spotify sign-in needs a secure (https://) address. On your phone, open the https link that "npm run phone" shows on your computer.' };
  }
  return { ok: true };
}

/** phones and tablets sign in in the same tab: mobile browsers often block or lose track of popups */
const signInInSameTab = () => isWeb() && (window.matchMedia?.('(pointer: coarse)').matches || window.innerWidth < 760);
const PENDING_KEY = 'rr.spotify.pending';
const RESULT_KEY = 'rr.spotify.result';

// ---------- PKCE helpers ----------
function randomString(len = 64): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}
async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// ---------- token storage ----------
let tokens: Tokens | null = null;
async function loadTokens(): Promise<Tokens | null> {
  try {
    const raw = await getStorage()?.getSecret(SECRET_KEY);
    tokens = raw ? (JSON.parse(raw) as Tokens) : null;
  } catch { tokens = null; }
  return tokens;
}
async function saveTokens(t: Tokens | null) {
  tokens = t;
  try { await getStorage()?.setSecret(SECRET_KEY, t ? JSON.stringify(t) : null); } catch (e) { console.warn('could not store Spotify tokens', e); }
}

async function tokenRequest(body: Record<string, string>): Promise<Tokens> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(body),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error_description || j.error || `Spotify sign-in failed (${res.status})`);
  return { access: j.access_token, refresh: j.refresh_token ?? tokens?.refresh ?? '', expiresAt: Date.now() + (j.expires_in - 60) * 1000 };
}

let refreshing: Promise<string> | null = null;
async function accessToken(): Promise<string> {
  if (!tokens) throw new Error('Not connected to Spotify.');
  if (Date.now() < tokens.expiresAt) return tokens.access;
  refreshing ??= (async () => {
    try {
      const t = await tokenRequest({ grant_type: 'refresh_token', refresh_token: tokens!.refresh, client_id: clientId() });
      await saveTokens(t);
      return t.access;
    } catch (e) {
      await saveTokens(null);
      st().set({ status: 'disconnected', error: 'Your Spotify session expired. Connect again.', user: null, now: null });
      throw e;
    } finally { refreshing = null; }
  })();
  return refreshing;
}

/** Calls the Web API; returns parsed JSON, or null for empty responses. */
export async function api<T = any>(path: string, init: RequestInit = {}, retry = true): Promise<T | null> {
  const token = await accessToken();
  const res = await fetch(path.startsWith('http') ? path : API + path, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(init.headers ?? {}) },
  });
  if (res.status === 401 && retry && tokens) { tokens.expiresAt = 0; return api<T>(path, init, false); }
  if (res.status === 204 || res.status === 202) return null;
  const text = await res.text();
  const j = text ? JSON.parse(text) : null;
  if (!res.ok) {
    const msg = j?.error?.message ?? `Spotify request failed (${res.status})`;
    const reason = j?.error?.reason;
    if (reason === 'PREMIUM_REQUIRED') throw new Error('Playback control needs Spotify Premium.');
    if (reason === 'NO_ACTIVE_DEVICE' || res.status === 404) throw new Error('No active Spotify device. Open Spotify on this computer or phone, or use the built-in player.');
    throw new Error(msg);
  }
  return j as T;
}

// ---------- sign in / out ----------
/** The popup lands on our /callback page, which posts its URL back (see handleAuthCallbackPage). */
async function waitForPopup(popup: Window, redirect: string): Promise<string> {
  const origin = new URL(redirect).origin;
  return new Promise((resolve, reject) => {
    const done = () => { clearInterval(t); window.removeEventListener('message', onMsg); };
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== origin || typeof e.data !== 'object' || e.data?.type !== 'studyverse-spotify-callback') return;
      done();
      try { popup.close(); } catch { /* ignore */ }
      resolve(String(e.data.url));
    };
    window.addEventListener('message', onMsg);
    const t = setInterval(() => {
      if (popup.closed) { done(); reject(new Error('Sign-in window was closed.')); }
    }, 400);
  });
}

/**
 * Phone: open Spotify's sign-in page in the system browser (Custom Tab). Spotify then opens
 * com.studyverse.app://callback, Android hands that link back to this app, and we read the code from it.
 */
async function waitForAppLink(authUrl: string, redirect: string): Promise<string> {
  const [{ App }, { Browser }] = await Promise.all([import('@capacitor/app'), import('@capacitor/browser')]);
  return new Promise((resolve, reject) => {
    let settled = false;
    const handles: { remove: () => Promise<void> }[] = [];
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      handles.forEach((h) => void h.remove());
      fn();
    };
    const keep = (h: { remove: () => Promise<void> }) => { if (settled) void h.remove(); else handles.push(h); };
    void App.addListener('appUrlOpen', ({ url }) => {
      if (!url.startsWith(redirect)) return;
      finish(() => resolve(url));
      void Browser.close().catch(() => {});
    }).then(keep);
    // The browser closes by itself when Spotify hands back to the app, so wait a moment for the link first.
    void Browser.addListener('browserFinished', () => {
      setTimeout(() => finish(() => reject(new Error('Sign-in window was closed.'))), 2500);
    }).then(keep);
    Browser.open({ url: authUrl, presentationStyle: 'popover' }).catch((e) => finish(() => reject(e)));
  });
}

/**
 * Call before booting the app. If this window is the Spotify sign-in popup returning to /callback,
 * hand the URL to the opener window and stop (returns true).
 */
export function handleAuthCallbackPage(): boolean {
  if (typeof window === 'undefined' || !location.pathname.endsWith('/callback')) return false;
  const opener = window.opener as Window | null;
  // signed in in this same tab (phones): keep the result for this tab and go back into the app
  if (!opener && sessionStorage.getItem(PENDING_KEY)) {
    sessionStorage.setItem(RESULT_KEY, location.href);
    location.replace(import.meta.env.BASE_URL ?? '/');
    return true;
  }
  if (opener) {
    // The code is useless without the PKCE verifier, which only the opener holds.
    opener.postMessage({ type: 'studyverse-spotify-callback', url: location.href }, '*');
    setTimeout(() => window.close(), 300);
  }
  document.body.innerHTML = '<p style="font:16px system-ui;padding:24px">Spotify sign-in finished. You can close this window.</p>';
  return true;
}

export async function connect(): Promise<void> {
  const can = canConnectHere();
  if (!can.ok) { st().set({ status: clientId() ? 'error' : 'unconfigured', error: can.reason ?? null }); return; }
  st().set({ status: 'connecting', error: null });
  try {
    const verifier = randomString(64);
    const state = randomString(16);
    const redirect = redirectUri();
    const params = new URLSearchParams({
      client_id: clientId(), response_type: 'code', redirect_uri: redirect, scope: SCOPES, state,
      code_challenge_method: 'S256', code_challenge: await challengeFor(verifier),
    });
    const authUrl = `${AUTH_URL}?${params}`;
    let callback: string;
    if (isTauri()) {
      // Rust opens the system browser and listens once on the loopback port; returns the callback URL.
      callback = await desktop.spotifyLoopback(authUrl, LOOPBACK_PORT);
      if (!callback.includes('?')) callback = `${redirect}?${callback}`;
    } else if (isCapacitor()) {
      callback = await waitForAppLink(authUrl, redirect);
    } else {
      const popup = signInInSameTab() ? null : window.open(authUrl, 'studyverse-spotify', 'width=480,height=720');
      if (!popup) {
        // same tab: Spotify's page opens here and comes back to /callback; finishRedirectSignIn() completes it
        sessionStorage.setItem(PENDING_KEY, JSON.stringify({ verifier, state, redirect }));
        location.assign(authUrl);
        return;
      }
      callback = await waitForPopup(popup, redirect);
    }
    await completeSignIn(callback, state, verifier, redirect);
  } catch (e) {
    st().set({ status: 'error', error: (e as Error).message });
  }
}

/** Checks Spotify's answer, swaps the code for tokens and connects. */
async function completeSignIn(callback: string, state: string, verifier: string, redirect: string) {
  const q = new URL(callback).searchParams;
  if (q.get('error')) throw new Error(q.get('error') === 'access_denied' ? 'Spotify access was not allowed.' : `Spotify: ${q.get('error')}`);
  if (q.get('state') !== state) throw new Error('Sign-in response did not match this request. Try again.');
  const code = q.get('code');
  if (!code) throw new Error('Spotify did not return a sign-in code.');
  const t = await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirect, client_id: clientId(), code_verifier: verifier });
  await saveTokens(t);
  await afterConnected();
  emit('toast', { title: 'Spotify connected', kind: 'info' });
}

/** Browser, same-tab sign-in: back from Spotify, finish connecting. Returns true if there was one to finish. */
async function finishRedirectSignIn(): Promise<boolean> {
  if (!isWeb()) return false;
  const result = sessionStorage.getItem(RESULT_KEY), pending = sessionStorage.getItem(PENDING_KEY);
  if (!result || !pending) return false;
  sessionStorage.removeItem(RESULT_KEY); sessionStorage.removeItem(PENDING_KEY);
  st().set({ status: 'connecting', error: null });
  try {
    const { verifier, state, redirect } = JSON.parse(pending) as { verifier: string; state: string; redirect: string };
    await completeSignIn(result, state, verifier, redirect);
  } catch (e) {
    st().set({ status: 'error', error: (e as Error).message });
  }
  return true;
}

export async function disconnect() {
  player?.disconnect();
  player = null;
  stopPolling();
  await saveTokens(null);
  st().set({ status: clientId() ? 'disconnected' : 'unconfigured', user: null, now: null, sdkDeviceId: null, error: null });
}

async function afterConnected() {
  const me = await api<any>('/me');
  st().set({ status: 'connected', error: null, user: { name: me?.display_name ?? me?.id ?? 'Spotify user', premium: me?.product === 'premium' } });
  // Android's WebView can't play Spotify's protected audio, so on the phone the Spotify app does the playing.
  // Phone browsers can't run Spotify's built-in web player either.
  if (isCapacitor() || (isWeb() && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent))) st().set({ sdkError: 'On your phone, music plays in the Spotify app: open Spotify once, then choose it under Devices → Play here.' });
  else if (me?.product === 'premium') void initSdk();
  else st().set({ sdkError: 'The built-in player needs Spotify Premium. You can still see what is playing.' });
  startPolling();
}

// ---------- Web Playback SDK ----------
let player: any = null;
let sdkLoading: Promise<void> | null = null;
function loadSdkScript(): Promise<void> {
  sdkLoading ??= new Promise((resolve, reject) => {
    if ((window as any).Spotify) { resolve(); return; }
    (window as any).onSpotifyWebPlaybackSDKReady = () => resolve();
    const s = document.createElement('script');
    s.src = 'https://sdk.scdn.co/spotify-player.js';
    s.async = true;
    s.onerror = () => { sdkLoading = null; reject(new Error('Could not load the Spotify player (offline?).')); };
    document.head.appendChild(s);
  });
  return sdkLoading;
}

async function initSdk() {
  if (player) return;
  try {
    await loadSdkScript();
    const Spotify = (window as any).Spotify;
    player = new Spotify.Player({
      name: 'Rigby’s Review',
      getOAuthToken: (cb: (t: string) => void) => { accessToken().then(cb).catch(() => {}); },
      volume: getSettings().audio.muted ? 0 : getSettings().audio.music,
    });
    player.addListener('ready', ({ device_id }: { device_id: string }) => st().set({ sdkDeviceId: device_id, sdkError: null }));
    player.addListener('not_ready', () => st().set({ sdkDeviceId: null }));
    player.addListener('initialization_error', ({ message }: any) => st().set({ sdkError: `Built-in player unavailable here (${message}). Spotify Connect still works.` }));
    player.addListener('authentication_error', ({ message }: any) => st().set({ sdkError: message }));
    player.addListener('account_error', () => st().set({ sdkError: 'The built-in player needs Spotify Premium.' }));
    player.addListener('playback_error', ({ message }: any) => st().set({ sdkError: message }));
    player.addListener('player_state_changed', (s: any) => { if (s) applySdkState(s); });
    const ok = await player.connect();
    if (!ok) st().set({ sdkError: 'The built-in player could not start. Use another Spotify device.' });
  } catch (e) {
    st().set({ sdkError: (e as Error).message });
  }
}

function applySdkState(s: any) {
  const t = s.track_window?.current_track;
  if (!t) return;
  st().set({
    now: {
      uri: t.uri, title: t.name, artist: (t.artists ?? []).map((a: any) => a.name).join(', '), album: t.album?.name ?? '',
      art: t.album?.images?.[0]?.url ?? null, durationMs: s.duration, progressMs: s.position, playing: !s.paused, at: Date.now(), device: 'Rigby’s Review',
    },
  });
}

// apply volume changes from Settings
useSettings.subscribe((s, prev) => {
  if (!player) return;
  if (s.settings.audio.music !== prev.settings.audio.music || s.settings.audio.muted !== prev.settings.audio.muted) {
    void player.setVolume(s.settings.audio.muted ? 0 : s.settings.audio.music);
  }
});

// ---------- now-playing polling (Connect) ----------
let pollTimer: ReturnType<typeof setInterval> | null = null;
function startPolling() {
  stopPolling();
  void refreshNowPlaying();
  pollTimer = setInterval(() => { if (!document.hidden) void refreshNowPlaying(); }, 6000);
}
function stopPolling() { if (pollTimer) clearInterval(pollTimer); pollTimer = null; }

export async function refreshNowPlaying() {
  if (!tokens) return;
  try {
    const p = await api<any>('/me/player?additional_types=track,episode');
    const item = p?.item;
    if (!item) { if (!st().sdkDeviceId) st().set({ now: null }); return; }
    st().set({
      now: {
        uri: item.uri, title: item.name,
        artist: (item.artists ?? []).map((a: any) => a.name).join(', ') || item.show?.name || '',
        album: item.album?.name ?? item.show?.name ?? '',
        art: item.album?.images?.[0]?.url ?? item.images?.[0]?.url ?? null,
        durationMs: item.duration_ms, progressMs: p.progress_ms ?? 0, playing: !!p.is_playing, at: Date.now(), device: p.device?.name ?? null,
      },
    });
  } catch { /* network hiccup: keep last state */ }
}

// ---------- controls ----------
function deviceQuery(deviceId?: string | null) { return deviceId ? `?device_id=${encodeURIComponent(deviceId)}` : ''; }

export async function playContext(contextUri: string, deviceId: string | null = st().sdkDeviceId) {
  const body = contextUri.includes(':track:') ? { uris: [contextUri] } : { context_uri: contextUri };
  await api('/me/player/play' + deviceQuery(deviceId), { method: 'PUT', body: JSON.stringify(body) });
  setTimeout(refreshNowPlaying, 800);
}
export async function resume() {
  if (player && st().now?.device === 'Rigby’s Review') { await player.resume(); return; }
  await api('/me/player/play', { method: 'PUT' });
  setTimeout(refreshNowPlaying, 600);
}
export async function pause() {
  if (player && st().now?.device === 'Rigby’s Review') { await player.pause(); return; }
  await api('/me/player/pause', { method: 'PUT' });
  setTimeout(refreshNowPlaying, 600);
}
export async function togglePlay() { return st().now?.playing ? pause() : resume(); }
export async function next() { await api('/me/player/next', { method: 'POST' }); setTimeout(refreshNowPlaying, 700); }
export async function previous() { await api('/me/player/previous', { method: 'POST' }); setTimeout(refreshNowPlaying, 700); }
export async function seek(ms: number) { await api(`/me/player/seek?position_ms=${Math.round(ms)}`, { method: 'PUT' }); setTimeout(refreshNowPlaying, 500); }
export async function transfer(deviceId: string, playNow = true) {
  await api('/me/player', { method: 'PUT', body: JSON.stringify({ device_ids: [deviceId], play: playNow }) });
  setTimeout(refreshNowPlaying, 900);
}
export async function devices(): Promise<Device[]> {
  const j = await api<any>('/me/player/devices');
  return (j?.devices ?? []).map((d: any) => ({ id: d.id, name: d.name, type: d.type, active: d.is_active, volume: d.volume_percent }));
}
export async function myPlaylists(): Promise<Playlist[]> {
  const out: Playlist[] = [];
  let url: string | null = '/me/playlists?limit=50';
  while (url && out.length < 200) {
    const j: any = await api<any>(url);
    for (const p of j?.items ?? []) {
      if (!p) continue;
      out.push({ uri: p.uri, id: p.id, name: p.name, tracks: p.tracks?.total ?? 0, image: p.images?.[0]?.url ?? null, owner: p.owner?.display_name ?? '' });
    }
    url = j?.next ?? null;
  }
  return out;
}
export async function searchPlaylists(q: string): Promise<Playlist[]> {
  const j = await api<any>(`/search?type=playlist&limit=20&q=${encodeURIComponent(q)}`);
  return (j?.playlists?.items ?? []).filter(Boolean).map((p: any) => ({
    uri: p.uri, id: p.id, name: p.name, tracks: p.tracks?.total ?? 0, image: p.images?.[0]?.url ?? null, owner: p.owner?.display_name ?? '',
  }));
}

/** Accepts a spotify: URI or an open.spotify.com link and returns a spotify: URI, or null. */
export function toSpotifyUri(input: string): string | null {
  const s = input.trim();
  if (/^spotify:(playlist|album|artist|track|show):[A-Za-z0-9]+$/.test(s)) return s;
  const m = s.match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?(playlist|album|artist|track|show)\/([A-Za-z0-9]+)/);
  return m ? `spotify:${m[1]}:${m[2]}` : null;
}

// ---------- study-session automation ----------
let started = false;
let warned = false;
export function initMusicAutomation() {
  if (started) return;
  started = true;
  void (async () => {
    if (!clientId()) { st().set({ status: 'unconfigured' }); }
    if (await finishRedirectSignIn()) return;
    const t = await loadTokens();
    if (t && clientId()) {
      st().set({ status: 'connecting' });
      try { await afterConnected(); } catch (e) { st().set({ status: tokens ? 'error' : 'disconnected', error: (e as Error).message }); }
    } else if (clientId()) st().set({ status: 'disconnected' });
  })();

  useSettings.subscribe((s, prev) => {
    if (s.settings.spotify.clientId !== prev.settings.spotify.clientId && st().status !== 'connected') {
      st().set({ status: s.settings.spotify.clientId.trim() ? 'disconnected' : 'unconfigured', error: null });
    }
  });

  on('study-session', async ({ state }) => {
    const m = getSettings().music;
    if (st().status !== 'connected') {
      if (state === 'start' && m.autoPlayOnStudy && m.studyPlaylistUri && !warned) {
        warned = true;
        emit('toast', { title: 'Study music is off', body: 'Connect Spotify in the Music app to play your study playlist automatically.', kind: 'info' });
      }
      return;
    }
    try {
      if (state === 'start' && m.autoPlayOnStudy && m.studyPlaylistUri) {
        if (st().now?.playing) return; // never interrupt what you're already listening to
        await playContext(m.studyPlaylistUri);
        st().set({ autoStarted: true });
      } else if (state === 'break' && m.pauseOnBreak && st().now?.playing) {
        await pause();
      } else if (state === 'resume' && m.pauseOnBreak && st().autoStarted && !st().now?.playing) {
        await resume();
      } else if (state === 'stop' && st().autoStarted) {
        if (st().now?.playing) await pause();
        st().set({ autoStarted: false });
      }
    } catch (e) {
      emit('toast', { title: 'Spotify', body: (e as Error).message, kind: 'warning' });
    }
  });
}
