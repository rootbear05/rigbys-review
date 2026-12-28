// Reads a part of a lesson out loud with a voice of the computer or phone. Nothing is sent anywhere: only voices that
// are installed on the device are used.
import { create } from 'zustand';
import type { LessonSection } from '@/types';
import { looksFilipino, sentencesOf } from '@/features/reviewer/language';
import { audioCtx } from '@/services/sound';
import { spokenCuts } from '@/utils/cuts';
import { pointOf } from './lessonCoach';

export const useSpeech = create<{ /** what is being read */ id: string | null }>(() => ({ id: null }));

const engine = () => (typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined' ? window.speechSynthesis : null);
/** voices arrive a moment after the first question, so ask early */
export function canSpeak(): boolean {
  const e = engine();
  if (!e) return false;
  return e.getVoices().length === 0 || e.getVoices().some((v) => v.localService);
}

/** symbols a voice stumbles over */
const say = (t: string) => spokenCuts(t).replace(/[→⟶➔➜]/g, ' gives ').replace(/⇌|↔/g, ' in balance with ').replace(/≈/g, ' about ').replace(/≤/g, ' at most ').replace(/≥/g, ' at least ').replace(/[•·|_]+/g, ' ').replace(/\s+/g, ' ').trim();

/** the words of a section in reading order, in short pieces: long ones are cut off by some voices */
export function spokenText(s: LessonSection): string[] {
  const out: string[] = [];
  const put = (t?: string) => { const line = t && say(t); if (line && /[\p{L}\p{N}]/u.test(line)) out.push(...sentencesOf(line).flatMap((x) => (x.length > 220 ? x.match(/.{1,200}(?:[\s,;]|$)/g) ?? [x] : [x]))); };
  put(`${s.title}.`);
  for (const it of s.items) {
    if (it.kind === 'figure' || it.kind === 'code' || it.kind === 'formula') continue;
    if (it.kind === 'definition') { put(`${it.title}: ${it.text}`); continue; }
    put(it.title && !/[.:?!]$/.test(it.title) ? `${it.title}.` : it.title);
    if (it.kind === 'table') { (it.rows ?? []).slice(it.head ? 1 : 0).forEach((r) => put(r.filter(Boolean).join(', '))); continue; }
    put(it.text);
    if (it.kind !== 'example') it.steps?.forEach((x) => put(pointOf(x).text));
  }
  return out;
}

let round = 0;
export function stopSpeaking() {
  round++;
  engine()?.cancel();
  if (useSpeech.getState().id) useSpeech.setState({ id: null });
}
export function speak(id: string, pieces: string[]) {
  const e = engine();
  stopSpeaking();
  if (!e || !pieces.length) return;
  const mine = ++round;
  const fil = looksFilipino(pieces.join(' '));
  const local = e.getVoices().filter((v) => v.localService);
  const voice = (fil && local.find((v) => /^(?:fil|tl)\b/i.test(v.lang))) || local.find((v) => v.lang.startsWith('en') && v.default) || local.find((v) => v.lang.startsWith('en')) || local[0];
  void audioCtx();
  useSpeech.setState({ id });
  const next = (i: number) => {
    if (mine !== round) return;
    if (i >= pieces.length) { useSpeech.setState({ id: null }); return; }
    const u = new SpeechSynthesisUtterance(pieces[i]);
    if (voice) { u.voice = voice; u.lang = voice.lang; }
    u.rate = 0.97;
    u.onend = () => next(i + 1);
    u.onerror = () => { if (mine === round) stopSpeaking(); };
    e.speak(u);
  };
  next(0);
}
