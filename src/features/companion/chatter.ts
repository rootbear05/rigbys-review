// Chatter: when you're on the main board and Rigby has been quiet for a while, he tells a random fun
// fact, a silly joke or a tip about the app. Inside a page (not games or quizzes) he waits much longer,
// then offers a tip about that page. Each line closes by itself after a few seconds. Both can be
// turned off in Settings › Companion.
import type { DialogueLine, Expression } from '@/types';
import { useCompanion } from '@/stores/companionStore';
import { getSettings } from '@/stores/settingsStore';
import { BOARD_TIPS, sectionTip } from './sectionLines';

export const FUN_FACTS: string[] = [
  'Fun fact: octopuses have three hearts, and their blood is blue.',
  'Fun fact: honey found in ancient Egyptian tombs was still edible. Honey basically never spoils.',
  'Fun fact: a day on Venus is longer than a year on Venus.',
  'Fun fact: bananas are berries, but strawberries are not.',
  'Fun fact: cats spend around two thirds of their lives asleep. Living the dream.',
  'Fun fact: sea otters hold hands while they sleep so they don’t drift apart.',
  'Fun fact: wombat poop is cube-shaped.',
  'Fun fact: your brain uses about 20% of your body’s energy, even though it’s only about 2% of your weight.',
  'Fun fact: the Eiffel Tower can grow about 15 cm taller in summer because the metal expands in the heat.',
  'Fun fact: a group of flamingos is called a "flamboyance".',
  'Fun fact: sharks existed before trees did.',
  'Fun fact: there are more possible ways to shuffle a deck of cards than there are atoms on Earth.',
  'Fun fact: the dot over a lowercase i or j is called a "tittle".',
  'Fun fact: water can boil and freeze at the same time. It’s called the triple point.',
  'Fun fact: Isaac Newton and Gottfried Leibniz invented calculus separately, at around the same time.',
  'Fun fact: the zero we use came from Indian mathematicians, and it reached Europe through Arabic texts.',
  'Fun fact: the Philippines has more than 7,600 islands.',
  'Fun fact: the tarsier, one of the smallest primates, lives in Bohol. Each of its eyes is about as big as its brain.',
  'Fun fact: a mole is 6.022 × 10²³ things. A mole of donuts would cover the Earth kilometres deep.',
  'Fun fact: helium was spotted in the Sun’s light in 1868, decades before anyone found it on Earth.',
  'Fun fact: one study estimated the human nose can tell apart over a trillion different smells.',
  'Fun fact: cats can’t taste sweet things. Sugar is wasted on me.',
  'Fun fact: a cat’s purr vibrates at about 25 to 150 hertz.',
  'Fun fact: hot water can sometimes freeze faster than cold water. It’s called the Mpemba effect.',
  'Fun fact: Saturn is less dense than water, so it would float in a big enough bathtub.',
  'Fun fact: lightning is about five times hotter than the surface of the Sun.',
  'Fun fact: the shortest war in history, between Britain and Zanzibar in 1896, lasted under 45 minutes.',
  'Fun fact: some turtles can breathe through their butts. Science is wild.',
  'Fun fact: taking short breaks while studying helps your brain remember more. That’s why Pomodoro works.',
  'Fun fact: testing yourself (like in Practice) helps you remember better than just re-reading. It’s called retrieval practice.',
  'Fun fact: sleep is when your brain moves what you learned into long-term memory. So sleep counts as studying!',
  'Fun fact: a bolt of lightning can carry about 300 million volts.',
  'Fun fact: Pluto hasn’t finished a single orbit around the Sun since it was discovered in 1930.',
  'Fun fact: the word "calculus" comes from the Latin for "small pebble". People used pebbles for counting.',
];

export const JOKES: string[] = [
  'Why was the math book sad? It had too many problems.',
  'I told my cat a chemistry joke. No reaction.',
  'Why did the cat sit on the computer? To keep an eye on the mouse.',
  'Parallel lines have so much in common. It’s a shame they’ll never meet.',
  'What do you call a pile of kittens? A meowtain.',
  'I would tell you a joke about sodium, but Na.',
  'Why do cats make terrible storytellers? They only have one tail.',
  'What do you call an angle that’s always complaining? Obtuse.',
  'I asked the librarian if they had books about paranoia. She whispered, "They’re right behind you."',
  'Why don’t scientists trust atoms? Because they make up everything.',
  'What’s a cat’s favourite colour? Purr-ple.',
  'I tried to catch fog yesterday. Mist.',
  'Why was six afraid of seven? Because seven ate nine.',
  'What did the zero say to the eight? Nice belt.',
  'How do you organize a space party? You planet.',
  'I’m reading a book about anti-gravity. It’s impossible to put down.',
  'What do you call a cat that loves to bowl? An alley cat.',
  'Why did the student eat his homework? The teacher said it was a piece of cake.',
  'What’s the derivative of my motivation? Zero. It’s a constant. A constant zero.',
  'Why did the integral break up with the derivative? It felt it was always being taken apart.',
  'Why don’t cats play poker in the jungle? Too many cheetahs.',
  'What do you call a sleeping dinosaur? A dino-snore.',
  'Did you hear about the claustrophobic astronaut? He just needed a little space.',
  'Why did the scarecrow win an award? He was outstanding in his field.',
  'What does a cat say when it makes a mistake? "Me-OW, my bad."',
  'Why are fish so smart? Because they live in schools.',
  'I’d tell you a UDP joke, but you might not get it.',
  'What did one ion say to the other? "I’ve got my ion you."',
  'Why did the calculator break up with the pencil? It found someone more calculating.',
  'What’s a cat’s favourite magazine? Good Mousekeeping.',
  'Why did the history book go to the doctor? It had too many dates.',
];

const JOKE_FACES: Expression[] = ['happy', 'excited', 'evil', 'celebrating'];
const FACT_FACES: Expression[] = ['thinking', 'surprised', 'excited', 'happy'];

let lastIdx = { fact: -1, joke: -1 };
function pick(list: string[], key: 'fact' | 'joke') {
  let i = Math.floor(Math.random() * list.length);
  if (i === lastIdx[key]) i = (i + 1) % list.length;
  lastIdx[key] = i;
  return list[i];
}

export function randomChatter(): DialogueLine {
  if (getSettings().dialogue.sectionTips && Math.random() < 0.2) {
    return { expression: Math.random() < 0.5 ? 'happy' : 'thinking', text: BOARD_TIPS[Math.floor(Math.random() * BOARD_TIPS.length)] };
  }
  const joke = Math.random() < 0.5;
  const text = joke ? pick(JOKES, 'joke') : pick(FUN_FACTS, 'fact');
  const faces = joke ? JOKE_FACES.filter((f) => f !== 'evil' || getSettings().dialogue.evilLaughs) : FACT_FACES;
  return { expression: faces[Math.floor(Math.random() * faces.length)], text };
}

const QUIET_MIN = 35_000, QUIET_MAX = 80_000;
/** inside a page Rigby waits a lot longer before offering a tip, so he doesn't break your focus */
const APP_QUIET_MIN = 150_000, APP_QUIET_MAX = 260_000;
/** pages where a tip would only distract (timed games and quizzes) */
const NO_TIPS = new Set(['competitive', 'memory', 'chess', 'rubiks', 'practice']);
const AUTO_CLOSE = new Set(['chatter', 'tip']);
/** how long a chatter line stays up once it has finished typing */
const linger = (text: string) => 6000 + text.length * 45;

export function initChatter(): () => void {
  let quietSince = Date.now();
  let gap = QUIET_MIN + Math.random() * (QUIET_MAX - QUIET_MIN);
  let appGap = APP_QUIET_MIN + Math.random() * (APP_QUIET_MAX - APP_QUIET_MIN);
  let lastId: number | null = null;
  let typedAt = 0;

  const unsub = useCompanion.subscribe((s, prev) => {
    if (s.location !== prev.location) quietSince = Date.now();
    if (s.current?.id !== prev.current?.id) {
      if (!s.current) quietSince = Date.now();
      typedAt = 0;
    }
    if (prev.talking && !s.talking) typedAt = Date.now();
  });

  const tick = setInterval(() => {
    const c = useCompanion.getState();
    const d = getSettings().dialogue;
    // close a chatter line by itself once it has been read
    if (c.current && AUTO_CLOSE.has(c.current.context ?? '') && c.current.id === lastId && !c.talking) {
      const since = typedAt || c.current.shownAt || Date.now();
      if (Date.now() - since > linger(c.current.text)) c.next();
      return;
    }
    if (c.current || c.queue.length) return;
    if (!d.showCompanion || document.hidden || document.querySelector('.modal-backdrop')) return;
    if (c.location.startsWith('app:')) {
      const appId = c.location.slice(4);
      if (!d.sectionTips || NO_TIPS.has(appId) || Date.now() - quietSince < appGap) return;
      const tip = sectionTip(appId);
      quietSince = Date.now();
      appGap = APP_QUIET_MIN + Math.random() * (APP_QUIET_MAX - APP_QUIET_MIN);
      if (!tip) return;
      c.say(tip, 'tip');
      lastId = useCompanion.getState().current?.id ?? null;
      return;
    }
    if (!d.idleChatter || c.location !== 'board') return;
    if (Date.now() - quietSince < gap) return;
    c.say(randomChatter(), 'chatter', 'board');
    lastId = useCompanion.getState().current?.id ?? null;
    gap = QUIET_MIN + Math.random() * (QUIET_MAX - QUIET_MIN);
  }, 2000);

  return () => { clearInterval(tick); unsub(); };
}
