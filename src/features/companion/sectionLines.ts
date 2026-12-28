// Rigby's lines for each part of the app. The first time you open a page he gives a short guided intro;
// after that he sometimes says hello, and if a page stays quiet for a while he drops a tip about it.
// All of these are about using the app (never course content). Turn them off in Settings › Companion.
import type { DialogueLine, Expression } from '@/types';
import { useCompanion } from '@/stores/companionStore';
import { getSettings } from '@/stores/settingsStore';

type L = { e: Expression; t: string };
interface SectionLines { intro: L[]; hello: L[]; tips: L[] }

export const SECTION_LINES: Record<string, SectionLines> = {
  study: {
    intro: [
      { e: 'excited', t: 'Welcome to Study, my natural habitat! Three tabs up top: Teach Me, Answer My Question and Let Me Solve It.' },
      { e: 'studying', t: 'Pick a subject and a topic on the left. In lessons I highlight the important bits and leave you tips, so watch for my little corner under each section.' },
    ],
    hello: [
      { e: 'happy', t: 'Back to the books! My favourite kind of books. The ones I can sit on.' },
      { e: 'studying', t: 'Study mode: activated. Whiskers: calibrated. Let\'s go.' },
      { e: 'excited', t: 'Ooh, which topic today? I\'ve been stretching my brain muscles. And my regular muscles. Mostly napping, though.' },
      { e: 'encouraging', t: 'One section at a time. Tiny steps are still steps, even tiny paw steps.' },
    ],
    tips: [
      { e: 'thinking', t: 'Tip: in a lesson, press "What\'s important?" and I\'ll walk you through the big ideas one by one.' },
      { e: 'studying', t: 'Tip: after a lesson, try Let Me Solve It on the same topic. Learning sticks better when you use it right away.' },
      { e: 'happy', t: 'Tip: the little source tags show you the exact page of your file.' },
      { e: 'thinking', t: 'Tip: in Answer My Question, try "Explain simply" when a definition feels like alphabet soup.' },
      { e: 'encouraging', t: 'Tip: solving without hints counts as an independent solve. Those count most toward mastery!' },
    ],
  },
  practice: {
    intro: [
      { e: 'excited', t: 'Practice! This is where your brain does push-ups. Pick a subject, choose question types and how many, then start.' },
      { e: 'thinking', t: 'Leave the difficulty on Adaptive and I\'ll match it to how you\'re doing. Every miss gets an explanation, so nothing goes to waste.' },
    ],
    hello: [
      { e: 'excited', t: 'Quiz time! I sharpened my pencils. Okay, I chewed them. Same thing.' },
      { e: 'happy', t: 'Ready for a few questions? I promise only some of them are sneaky. Hehe.' },
      { e: 'encouraging', t: 'Practice beats re-reading. Your future self is already high-fiving you.' },
    ],
    tips: [
      { e: 'thinking', t: 'Tip: getting things wrong in practice is fine. It shows exactly what to review before it really counts.' },
      { e: 'studying', t: 'Tip: the Question bank tab lets you write your own questions. Writing them is studying too!' },
      { e: 'happy', t: 'Tip: flashcards you know come back later and later. Five minutes a day is plenty. Ask any cat: little and often.' },
      { e: 'thinking', t: 'Tip: read the explanation even when you get it right. Sometimes you were right for the wrong reason.' },
    ],
  },
  subjects: {
    intro: [{ e: 'happy', t: 'This is Subjects: the filing cabinet of your brain. Add, rename and reorder subjects, topics and subtopics here.' }],
    hello: [{ e: 'neutral', t: 'Tidying up? I respect an organised cat. Person. Organised person.' }, { e: 'thinking', t: 'Every lesson, quiz and progress bar follows these topics. Handle with care!' }],
    tips: [{ e: 'thinking', t: 'Tip: set the day of your exam here, and I count down on the board.' }, { e: 'studying', t: 'Tip: Print turns a whole subject into a paper reviewer, with the answers at the end.' }],
  },
  library: {
    intro: [
      { e: 'studying', t: 'My Files! Everything you gave me lives here. Click a file to see what I made from it, or search inside all of them.' },
      { e: 'happy', t: 'I read PDFs, Word, slides, sheets, photos, e-books and more, right here on this device. Drop some in and watch me go!' },
    ],
    hello: [{ e: 'studying', t: 'Shh, the files are sleeping. *whispers* Hi.' }, { e: 'happy', t: 'Looking for something? I love a good page-hunt.' }],
    tips: [
      { e: 'thinking', t: 'Tip: got a quiz without answers? Add its answer key too, and I match them by number.' },
      { e: 'studying', t: 'Tip: give me a folder to watch, and new files in it become reviewers by themselves.' },
    ],
  },
  solvers: {
    intro: [{ e: 'excited', t: 'Solvers! Type a problem and I show every step. Calculus, chemistry and statistics are here, and so are the formulas from your own files.' }],
    hello: [{ e: 'thinking', t: 'Beep boop, calculating. Just kidding, I\'m a cat. The solver does the math.' }, { e: 'happy', t: 'Need to check an answer? I\'ll show my work. Unlike some cats.' }],
    tips: [
      { e: 'thinking', t: 'Tip: try the problem on paper first, then use the solver to check each step. That\'s how it sticks.' },
      { e: 'studying', t: 'Tip: in “Your formulas”, leave the thing you are looking for empty, and I turn the formula around for you.' },
    ],
  },
  calculator: {
    intro: [{ e: 'happy', t: 'The Calculator: scientific functions plus a unit converter. Powers and roots go in neat little boxes, so the screen stays readable.' }],
    hello: [{ e: 'neutral', t: 'Number crunching? I prefer kibble crunching, but okay.' }],
    tips: [{ e: 'thinking', t: 'Tip: the Quiz Arena has its own calculator button that opens at the side.' }],
  },
  progress: {
    intro: [{ e: 'happy', t: 'Progress shows your study time, accuracy, mastery and the topics that could use some love. It\'s a mirror, but nicer.' }],
    hello: [{ e: 'excited', t: 'Let\'s see those numbers! I bet they went up. I can feel it in my whiskers.' }, { e: 'encouraging', t: 'Every bar here started at zero. Look how far you\'ve come!' }],
    tips: [{ e: 'thinking', t: 'Tip: mastery counts recent answers most, and hard questions count extra. Finishing lessons gives it a little boost too.' }],
  },
  pinboard: {
    intro: [{ e: 'excited', t: 'The Progress Board! Every topic is a card on a corkboard, with string joining each subject. Click any card for the details.' }],
    hello: [{ e: 'thinking', t: '*adjusts detective hat* The case of the unfinished topics. Let\'s crack it.' }, { e: 'happy', t: 'So many pins! I resisted batting at the string. Barely.' }],
    tips: [{ e: 'thinking', t: 'Tip: cards with a little progress are topics you\'ve started. Finish one before starting three more!' }],
  },
  desk: {
    intro: [{ e: 'happy', t: 'Your Desk! Pin up pictures and stickers and arrange your little things. A cozy desk makes a cozy brain.' }],
    hello: [{ e: 'happy', t: 'Ah, the desk. Is there room for a cat on it? Asking for me.' }],
    tips: [{ e: 'neutral', t: 'Tip: stickers come from achievements and the Cozy Store.' }],
  },
  store: {
    intro: [{ e: 'excited', t: 'The Cozy Store! Spend study coins on decorations, cat toys, themes, player skins and my outfits. Everything is just for looks.' }],
    hello: [{ e: 'excited', t: 'Shopping! I\'d like a hat. And another hat. And a hat for the hat.' }, { e: 'happy', t: 'Window shopping counts as cardio, right?' }],
    tips: [{ e: 'thinking', t: 'Tip: things you buy are equipped from Rewards. Cat toys show up on the floor strip.' }],
  },
  timer: {
    intro: [{ e: 'studying', t: 'The Study Timer: Pomodoro, countdown, stopwatch or auto-tracking. It only counts while you\'re active. No sneaky naps. That\'s MY job.' }],
    hello: [{ e: 'studying', t: 'Tick tock! Want to try a Pomodoro? Twenty-five minutes of focus, then a break.' }, { e: 'happy', t: 'Timer time! Every minute you study helps unlock the minigames.' }],
    tips: [{ e: 'thinking', t: 'Tip: change the Pomodoro and break lengths in Settings › Study & games.' }],
  },
  rewards: {
    intro: [{ e: 'celebrating', t: 'Rewards! Your level, XP, achievements and everything you own. Equip what you bought here.' }],
    hello: [{ e: 'excited', t: 'Trophy room! Let\'s admire your shiny things. I like shiny things.' }],
    tips: [{ e: 'thinking', t: 'Tip: each achievement says how to earn it. Some unlock exclusive items in the store!' }],
  },
  minigames: {
    intro: [{ e: 'excited', t: 'The games hub! Each game unlocks after enough study time today. Study first, play later. That\'s the deal. I wrote the contract.' }],
    hello: [{ e: 'excited', t: 'Game break? You\'ve earned it. Probably. I didn\'t check. ...I checked. You did.' }],
    tips: [{ e: 'thinking', t: 'Tip: change how many study minutes each game needs in Settings › Study & games.' }],
  },
  memory: {
    intro: [{ e: 'happy', t: 'Flashcard Memory: flip cards and match each term with its partner from your own questions. A break that sneaks in some studying. Hehe.' }],
    hello: [{ e: 'thinking', t: 'Remember where everything is? I can\'t even remember where I left my tail.' }],
    tips: [],
  },
  chess: {
    intro: [
      { e: 'evil', t: 'Ah... mon cousin, Le Rigby. Beret, baguette, moustache, ego. Beat him for me, please.' },
      { e: 'happy', t: 'Pick a level, choose White or Black, and click a piece to see its moves. Croissant is easy. Grand Maître is... very French about it.' },
    ],
    hello: [{ e: 'thinking', t: 'Rematch with Le Rigby? Remember: protect the king. He\'s a bit of a drama queen.' }, { e: 'excited', t: 'Show that baguette who\'s boss!' }],
    tips: [],
  },
  rubiks: {
    intro: [{ e: 'excited', t: 'The cube! Drag to spin it around, then hover a square and pick an arrow to turn its row. On a phone, tap a square first.' }],
    hello: [{ e: 'thinking', t: 'Six faces, nine squares each, and zero patience in this cat. Good luck!' }],
    tips: [],
  },
  competitive: {
    intro: [{ e: 'excited', t: 'Welcome to the Quiz Arena! Quiz Show and Elimination are for friends on this device. Solo Challenge is timed and counts toward your progress.' }],
    hello: [{ e: 'excited', t: 'Arena time! Stretch those fingers. And maybe your neck. Mostly the fingers.' }, { e: 'evil', t: 'Hehehe... I\'ll be cheering. And judging. Mostly cheering.' }],
    tips: [],
  },
  music: {
    intro: [{ e: 'happy', t: 'The Music page: play Spotify with your own account, or music files from your device. Add .lrc files and I\'ll show the lyrics.' }],
    hello: [{ e: 'excited', t: 'Music! I\'ll do my little head bob.' }, { e: 'happy', t: 'Study beats? Excellent. My tail keeps the rhythm.' }],
    tips: [{ e: 'thinking', t: 'Tip: try the cassette skin. Its little reels spin while the song plays!' }],
  },
  notes: {
    intro: [{ e: 'happy', t: 'Notes! Type or draw with a pen, highlighter and eraser. Everything saves by itself.' }],
    hello: [{ e: 'studying', t: 'Taking notes? Writing things in your own words is a superpower.' }],
    tips: [{ e: 'thinking', t: 'Tip: tag a note with a subject so you can find it again later.' }],
  },
  settings: {
    intro: [{ e: 'neutral', t: 'Settings! Themes, sound, accessibility, my voice, the cat, backups... it\'s all in the tabs on the left.' }],
    hello: [{ e: 'thinking', t: 'Fiddling with knobs? Don\'t turn off my jokes. ...Please.' }],
    tips: [{ e: 'thinking', t: 'Tip: make a backup in Data & backup every so often. It keeps all your progress in one file.' }],
  },
  companion: {
    intro: [{ e: 'excited', t: 'My page! Rename me, change my voice, try my faces or swap in your own sprites. Be gentle.' }],
    hello: [{ e: 'happy', t: 'Oh, you came to visit me? I\'m blushing. Under the fur.' }],
    tips: [],
  },
  phone: {
    intro: [{ e: 'happy', t: 'Your retro phone! App shortcuts, now playing, and Messages, where you can reread what I\'ve said.' }],
    hello: [{ e: 'neutral', t: 'Ring ring! It\'s me. I\'m the call.' }],
    tips: [],
  },
  notifications: {
    intro: [{ e: 'neutral', t: 'The Notification center keeps every reward, achievement and reminder, in case you missed one.' }],
    hello: [],
    tips: [],
  },
};

/** App tips mixed into the board chatter. */
export const BOARD_TIPS: string[] = [
  'Did you know? You can ask me how anything works. Press Ctrl + / or the little ? on my speech bubble.',
  'Did you know? Arrange at the top of the board lets you move, hide and bring back widgets.',
  'Did you know? Study pages have a side rail. Press Edit there to bring the timer or notes beside your lesson.',
  'Did you know? Minigames unlock with study time. Every minute you study counts!',
  'Did you know? Le Rigby, my French cousin, is waiting in the games for a chess match. He is very smug about it.',
  'Did you know? Answer My Question searches your own files and tells you the exact page.',
  'Did you know? You can drop files anywhere on the app, and I turn them into a reviewer.',
  'Did you know? Ctrl + K finds any topic, file or note, even the words inside your files.',
  'Did you know? A photo of a printed page works too. Hold it straight and give me good light.',
  'Did you know? I keep a safety copy every day. Settings › Data & backup has them all.',
  'Did you know? Right-click me to tuck me away. Not that you\'d want to. Right? ...Right?',
];

const SEEN_KEY = 'rr.guide.seen';
function seen(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(SEEN_KEY) || '{}'); } catch { return {}; }
}
function markSeen(id: string) {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify({ ...seen(), [id]: Date.now() })); } catch { /* storage off */ }
}
/** Forget which pages Rigby already introduced, so every intro plays again. */
export function resetSectionIntros() {
  try { localStorage.removeItem(SEEN_KEY); } catch { /* */ }
}

const last = new Map<string, number>();
function pickFrom(list: L[], key: string): L | null {
  if (!list.length) return null;
  let i = Math.floor(Math.random() * list.length);
  if (list.length > 1 && last.get(key) === i) i = (i + 1) % list.length;
  last.set(key, i);
  return list[i];
}

/** A tip about the page you are on, or null if it has none. */
export function sectionTip(appId: string): DialogueLine | null {
  const l = pickFrom(SECTION_LINES[appId]?.tips ?? [], `tip:${appId}`);
  return l ? { expression: l.e, text: l.t } : null;
}

const HELLO_CHANCE = 0.35;
const HELLO_GAP = 4 * 60_000;

/** Watches where you go and greets each page: a guided intro the first time, sometimes a hello later. */
export function initSectionLines(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const unsub = useCompanion.subscribe((s, prev) => {
    if (s.location === prev.location || !s.location.startsWith('app:')) return;
    const appId = s.location.slice(4);
    if (timer) clearTimeout(timer);
    // a short pause so the page is on screen first
    timer = setTimeout(() => {
      timer = null;
      const d = getSettings().dialogue;
      const c = useCompanion.getState();
      if (!d.sectionTips || !d.showCompanion || c.location !== s.location) return;
      const lines = SECTION_LINES[appId];
      if (!lines) return;
      // the evil face goes with the laugh, so it follows the evil-laugh setting
      const line = (l: L): DialogueLine => ({ expression: l.e === 'evil' && !d.evilLaughs ? 'happy' : l.e, text: l.t });
      const visited = seen()[appId];
      if (!visited) {
        markSeen(appId);
        c.say(lines.intro.map(line), 'section-intro');
        return;
      }
      if (Date.now() - (last.get(`hello-at:${appId}`) ?? 0) < HELLO_GAP || Math.random() > HELLO_CHANCE) return;
      if (c.current) return; // something more relevant is already being said
      const l = pickFrom(lines.hello, `hello:${appId}`);
      if (!l) return;
      last.set(`hello-at:${appId}`, Date.now());
      c.say(line(l), 'section-hello');
    }, 700);
  });
  return () => { if (timer) clearTimeout(timer); unsub(); };
}
