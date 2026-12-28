// UI sounds. Your own clips (public/assets/sounds) are used for app start, click, error and the
// companion's evil laugh; the rest are synthesized with WebAudio so they work offline with no files.
import { getSettings } from '@/stores/settingsStore';

export type SoundName =
  | 'click' | 'open' | 'close' | 'correct' | 'wrong' | 'levelup' | 'notify' | 'coin' | 'start' | 'error' | 'evil' | 'meow'
  /** almost right: a half-step "so close" wobble */
  | 'nearly'
  | 'buy' | 'equip' | 'unequip' | 'achievement' | 'page' | 'flip' | 'flag' | 'hint' | 'sticker' | 'trash' | 'timer';

let ctx: AudioContext | null = null;
export function audioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

// ---------- sample clips ----------
const SAMPLE_FILES: Partial<Record<SoundName, string>> = {
  start: 'assets/sounds/app-start.mp3',
  click: 'assets/sounds/click.mp3',
  error: 'assets/sounds/error.mp3',
  wrong: 'assets/sounds/error.mp3',
  evil: 'assets/sounds/evil-laugh.mp3',
};
const buffers = new Map<string, AudioBuffer | null>();

async function loadBuffer(url: string): Promise<AudioBuffer | null> {
  if (buffers.has(url)) return buffers.get(url)!;
  const ac = audioCtx();
  if (!ac) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(String(res.status));
    const buf = await ac.decodeAudioData(await res.arrayBuffer());
    buffers.set(url, buf);
    return buf;
  } catch {
    buffers.set(url, null);
    return null;
  }
}

/** Decode the clips ahead of time so the first click is instant. */
export function preloadSounds() {
  for (const url of new Set(Object.values(SAMPLE_FILES))) void loadBuffer(url!);
}

function playBuffer(buf: AudioBuffer, volume: number) {
  const ac = audioCtx();
  if (!ac) return;
  const src = ac.createBufferSource();
  const gain = ac.createGain();
  gain.gain.value = volume;
  src.buffer = buf;
  src.connect(gain).connect(ac.destination);
  src.start();
}

// ---------- synthesized ----------
type Note = [freq: number, start: number, dur: number];
const PATTERNS: Partial<Record<SoundName, Note[]>> = {
  click: [[880, 0, 0.04]],
  open: [[523, 0, 0.06], [784, 0.05, 0.08]],
  close: [[659, 0, 0.06], [440, 0.05, 0.08]],
  correct: [[659, 0, 0.09], [880, 0.08, 0.09], [1175, 0.16, 0.14]],
  wrong: [[330, 0, 0.12], [247, 0.1, 0.18]],
  error: [[330, 0, 0.12], [247, 0.1, 0.18]],
  levelup: [[523, 0, 0.1], [659, 0.1, 0.1], [784, 0.2, 0.1], [1047, 0.3, 0.25]],
  notify: [[988, 0, 0.07], [1319, 0.08, 0.12]],
  coin: [[1319, 0, 0.05], [1760, 0.05, 0.12]],
  start: [[523, 0, 0.1], [784, 0.1, 0.18]],
  nearly: [[587, 0, 0.09], [698, 0.09, 0.09], [659, 0.18, 0.2]],
  buy: [[988, 0, 0.05], [1319, 0.05, 0.05], [1760, 0.1, 0.05], [2093, 0.15, 0.16]],
  equip: [[784, 0, 0.05], [1175, 0.05, 0.1]],
  unequip: [[1175, 0, 0.05], [784, 0.05, 0.1]],
  achievement: [[784, 0, 0.08], [988, 0.08, 0.08], [1175, 0.16, 0.08], [1568, 0.24, 0.12], [1319, 0.36, 0.08], [1568, 0.44, 0.3]],
  page: [[1568, 0.04, 0.025]],
  flip: [[1047, 0.02, 0.03]],
  flag: [[698, 0, 0.05], [1047, 0.05, 0.08]],
  hint: [[1319, 0, 0.06], [1568, 0.07, 0.06], [2093, 0.14, 0.14]],
  sticker: [[523, 0, 0.04], [1047, 0.04, 0.06]],
  trash: [[392, 0.03, 0.06], [262, 0.09, 0.1]],
  timer: [[880, 0, 0.06], [1319, 0.07, 0.1]],
};
/** filtered-noise layers for paper/whoosh sounds: [type, freq, Q, start, dur, gain] */
const NOISE: Partial<Record<SoundName, [BiquadFilterType, number, number, number, number, number][]>> = {
  page: [['highpass', 3200, 0.7, 0, 0.11, 0.5]],
  flip: [['bandpass', 2400, 1.2, 0, 0.06, 0.55]],
  sticker: [['bandpass', 1800, 2, 0, 0.03, 0.4]],
  trash: [['lowpass', 1400, 0.8, 0, 0.05, 0.6], ['bandpass', 900, 1, 0.06, 0.12, 0.5]],
};
const WAVE: Record<string, OscillatorType> = { soft: 'sine', chime: 'triangle', chip: 'square' };

function synth(name: SoundName, vol: number) {
  const ac = audioCtx();
  const pattern = PATTERNS[name];
  if (!ac || !pattern) return;
  const pack = getSettings().audio.soundPack;
  const wave = WAVE[pack] ?? 'sine';
  const v = vol * (wave === 'square' ? 0.05 : 0.12);
  const t0 = ac.currentTime + 0.01;
  for (const [type, freq, q, start, dur, g] of NOISE[name] ?? []) noiseBurst(ac, ac.destination, t0 + start, dur, type, freq, q, vol * 0.25 * g);
  for (const [f, start, dur] of pattern) {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = wave;
    osc.frequency.value = f;
    gain.gain.setValueAtTime(0, t0 + start);
    gain.gain.linearRampToValueAtTime(v, t0 + start + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + start + dur + (pack === 'chime' ? 0.25 : 0.02));
    osc.connect(gain).connect(ac.destination);
    osc.start(t0 + start);
    osc.stop(t0 + start + dur + 0.3);
  }
}

function meow(vol: number) {
  const ac = audioCtx();
  if (!ac) return;
  const t = ac.currentTime + 0.01;
  const osc = ac.createOscillator();
  const f1 = ac.createBiquadFilter();
  const g = ac.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(620, t);
  osc.frequency.linearRampToValueAtTime(900, t + 0.12);
  osc.frequency.linearRampToValueAtTime(560, t + 0.38);
  f1.type = 'bandpass'; f1.Q.value = 3;
  f1.frequency.setValueAtTime(900, t);
  f1.frequency.linearRampToValueAtTime(1800, t + 0.15);
  f1.frequency.linearRampToValueAtTime(700, t + 0.38);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol * 0.18, t + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
  osc.connect(f1).connect(g).connect(ac.destination);
  osc.start(t); osc.stop(t + 0.45);
}

/** The answer sound for a graded response: right, almost right, or wrong. */
export function answerSound(r: { correct: boolean; close?: boolean }) {
  play(r.correct ? 'correct' : r.close ? 'nearly' : 'wrong');
}

export function play(name: SoundName) {
  const s = getSettings().audio;
  if (s.muted || s.sfx <= 0) return;
  if (name === 'meow') { meow(s.sfx); return; }
  const url = SAMPLE_FILES[name];
  // The user's click clip replaces synthesized clicks only for the default "soft" pack.
  const useSample = url && !(name === 'click' && s.soundPack !== 'soft');
  if (useSample) {
    const cached = buffers.get(url!);
    if (cached) { playBuffer(cached, s.sfx * (name === 'click' ? 0.6 : 0.9)); return; }
    if (cached === undefined) {
      void loadBuffer(url!).then((b) => { if (b) playBuffer(b, s.sfx * (name === 'click' ? 0.6 : 0.9)); else synth(name, s.sfx); });
      return;
    }
  }
  synth(name, s.sfx);
}

// ---------- Animalese voice ----------
// Animalese is every letter's *name* spoken super fast and pitched up ("bee", "kay", "ess"...), so the
// words blur into a chirpy babble. We synthesize that offline-safe with no samples: a buzzy glottal
// source runs through three vowel formants (raised ~35% for the sped-up "chipmunk" colour), and each
// letter gets its own onset (plosive pop, hiss, nasal hum) and vowel glide taken from its English name.
type Vowel = 'i' | 'e' | 'eh' | 'a' | 'ah' | 'o' | 'u' | 'uh';
const VOWEL_F: Record<Vowel, [number, number, number]> = {
  i: [280, 2250, 2900], e: [480, 1900, 2550], eh: [560, 1750, 2450], a: [750, 1250, 2450],
  ah: [720, 1100, 2400], o: [520, 900, 2350], u: [320, 880, 2250], uh: [620, 1200, 2400],
};
type Onset = 'none' | 'pop-lo' | 'pop-mid' | 'pop-hi' | 'hiss' | 'shh' | 'fff' | 'buzz' | 'hum' | 'glide';
interface Syl { on: Onset; v: Vowel; to?: Vowel; coda?: 'hiss' | 'hum' | 'fff' | 'l' | 'shh'; voiced?: boolean }
// Letter names, roughly: a="ay", b="bee", c="see", f="eff", h="aitch", w="dub-yu", y="why"...
const LETTER: Record<string, Syl> = {
  a: { on: 'none', v: 'e', to: 'i' },       b: { on: 'pop-lo', v: 'i', voiced: true },
  c: { on: 'hiss', v: 'i' },                d: { on: 'pop-mid', v: 'i', voiced: true },
  e: { on: 'none', v: 'i' },                f: { on: 'none', v: 'eh', coda: 'fff' },
  g: { on: 'shh', v: 'i', voiced: true },   h: { on: 'none', v: 'e', to: 'i', coda: 'shh' },
  i: { on: 'none', v: 'a', to: 'i' },       j: { on: 'shh', v: 'e', to: 'i', voiced: true },
  k: { on: 'pop-hi', v: 'e', to: 'i' },     l: { on: 'none', v: 'eh', coda: 'l' },
  m: { on: 'none', v: 'eh', coda: 'hum' },  n: { on: 'none', v: 'eh', coda: 'hum' },
  o: { on: 'none', v: 'o', to: 'u' },       p: { on: 'pop-lo', v: 'i' },
  q: { on: 'pop-hi', v: 'i', to: 'u' },     r: { on: 'none', v: 'ah', to: 'uh' },
  s: { on: 'none', v: 'eh', coda: 'hiss' }, t: { on: 'pop-mid', v: 'i' },
  u: { on: 'glide', v: 'i', to: 'u' },      v: { on: 'buzz', v: 'i', voiced: true },
  w: { on: 'pop-lo', v: 'uh', to: 'u', voiced: true }, x: { on: 'none', v: 'eh', coda: 'hiss' },
  y: { on: 'glide', v: 'a', to: 'i' },      z: { on: 'buzz', v: 'i', voiced: true },
};
// Digits babble with the vowel of their names (one, two, three...).
const DIGIT: Vowel[] = ['i', 'uh', 'u', 'i', 'o', 'a', 'i', 'eh', 'e', 'a'];
const FORMANT_SHIFT = 1.35;

let glottal: PeriodicWave | null = null;
let noiseBuf: AudioBuffer | null = null;
function voiceParts(ac: AudioContext) {
  if (!glottal) {
    // Harmonics falling off a bit faster than a sawtooth: buzzy like a voice, not harsh like a synth.
    const n = 48;
    const real = new Float32Array(n), imag = new Float32Array(n);
    for (let k = 1; k < n; k++) imag[k] = 1 / Math.pow(k, 1.15);
    glottal = ac.createPeriodicWave(real, imag);
  }
  if (!noiseBuf || noiseBuf.sampleRate !== ac.sampleRate) {
    const len = Math.floor(ac.sampleRate * 0.2);
    noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  return { glottal, noiseBuf };
}

function noiseBurst(ac: AudioContext, out: AudioNode, t: number, dur: number, type: BiquadFilterType, freq: number, q: number, gain: number) {
  const src = ac.createBufferSource();
  src.buffer = voiceParts(ac).noiseBuf;
  const f = ac.createBiquadFilter();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ac.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + Math.min(0.004, dur / 3));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(out);
  src.start(t, Math.random() * 0.1);
  src.stop(t + dur + 0.01);
}

let lastBlip = -1;
let phrasePos = 0;

export function speakChar(ch: string, opts: { pitch?: number } = {}) {
  const s = getSettings();
  if (!s.dialogue.voice || s.audio.muted || s.audio.sfx <= 0) return;
  const lower = ch.toLowerCase();
  if (/[.!?\n]/.test(lower)) { phrasePos = 0; return; }
  if (!/[a-z0-9]/.test(lower)) return;
  const ac = audioCtx();
  if (!ac) return;
  const now = ac.currentTime;
  if (now - lastBlip < 0.04) return; // at very fast text speeds, skip letters rather than buzz
  lastBlip = now;

  const syl: Syl = LETTER[lower] ?? { on: 'none', v: DIGIT[+lower] ?? 'uh' };
  const { glottal } = voiceParts(ac);
  const t = now + 0.004;
  const dur = 0.072 + (syl.coda ? 0.012 : 0);
  const vol = s.audio.sfx * 0.55;

  // Pitch: Rigby's base (Settings → voice pitch), a per-letter wobble, and a gentle droop over a phrase.
  const pitch = opts.pitch ?? s.dialogue.voicePitch;
  const wobble = (((lower.charCodeAt(0) * 37) % 7) - 3) * 0.6 + (Math.random() - 0.5) * 1.4;
  const droop = -Math.min(2.5, phrasePos * 0.12);
  phrasePos++;
  const f0 = 205 * pitch * Math.pow(2, (wobble + droop) / 12);

  const out = ac.createGain();
  out.connect(ac.destination);

  // voiced part
  const vStart = t + (syl.on.startsWith('pop') && !syl.voiced ? 0.012 : syl.on === 'hiss' || syl.on === 'shh' ? 0.018 : 0);
  const osc = ac.createOscillator();
  osc.setPeriodicWave(glottal);
  osc.frequency.setValueAtTime(f0 * 1.04, vStart);
  osc.frequency.linearRampToValueAtTime(f0 * 1.07, vStart + dur * 0.3);
  osc.frequency.linearRampToValueAtTime(f0 * 0.93, t + dur);
  const venv = ac.createGain();
  venv.gain.setValueAtTime(0, vStart);
  venv.gain.linearRampToValueAtTime(vol, vStart + 0.008);
  venv.gain.setValueAtTime(vol, t + dur * 0.6);
  venv.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const soft = ac.createBiquadFilter();
  soft.type = 'lowpass'; soft.frequency.value = 4800; soft.Q.value = 0.5;
  osc.connect(venv).connect(soft);

  const from = VOWEL_F[syl.v];
  let to = syl.to ? VOWEL_F[syl.to] : from;
  if (syl.coda === 'hum') to = [260, 1100, 2300];
  if (syl.coda === 'l') to = [360, 1000, 2600];
  const start = syl.on === 'glide' ? VOWEL_F.i : from;
  const gains = [1, 0.55, 0.22];
  const bws = [90, 120, 170];
  for (let k = 0; k < 3; k++) {
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    const a = start[k] * FORMANT_SHIFT, m = from[k] * FORMANT_SHIFT, b = to[k] * FORMANT_SHIFT;
    bp.frequency.setValueAtTime(a, vStart);
    if (syl.on === 'glide') bp.frequency.linearRampToValueAtTime(m, vStart + dur * 0.35);
    bp.frequency.setValueAtTime(m, t + dur * 0.4);
    bp.frequency.linearRampToValueAtTime(b, t + dur * 0.85);
    bp.Q.value = (m / bws[k]) * 0.8;
    const g = ac.createGain();
    g.gain.value = gains[k] * 2.2;
    soft.connect(bp).connect(g).connect(out);
  }

  // consonants
  switch (syl.on) {
    case 'pop-lo': noiseBurst(ac, out, t, 0.014, 'lowpass', 1200, 0.7, vol * 0.5); break;
    case 'pop-mid': noiseBurst(ac, out, t, 0.016, 'bandpass', 4200, 1.2, vol * 0.55); break;
    case 'pop-hi': noiseBurst(ac, out, t, 0.02, 'bandpass', 2200, 1.4, vol * 0.6); break;
    case 'hiss': noiseBurst(ac, out, t, 0.03, 'highpass', 5200, 0.8, vol * 0.35); break;
    case 'shh': noiseBurst(ac, out, t, 0.03, 'bandpass', 2800, 1.1, vol * 0.4); break;
    case 'buzz': noiseBurst(ac, out, t, 0.022, 'highpass', 4500, 0.7, vol * 0.25); break;
  }
  const codaAt = t + dur * 0.6;
  if (syl.coda === 'hiss') noiseBurst(ac, out, codaAt, 0.035, 'highpass', 5200, 0.8, vol * 0.3);
  if (syl.coda === 'shh') noiseBurst(ac, out, codaAt, 0.035, 'bandpass', 2800, 1.1, vol * 0.32);
  if (syl.coda === 'fff') noiseBurst(ac, out, codaAt, 0.03, 'bandpass', 3000, 0.4, vol * 0.22);

  osc.start(vStart);
  osc.stop(t + dur + 0.02);
  setTimeout(() => out.disconnect(), (dur + 0.12) * 1000);
}
