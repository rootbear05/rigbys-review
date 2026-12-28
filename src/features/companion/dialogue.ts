// Scripted dialogue bank. The companion is a fictional study guide character:
// lines are predefined, picked by context, and never claim to be a real person.
import type { CompanionEvent } from '@/services/events';
import type { DialogueLine, Expression } from '@/types';
import { VARIANTS } from '@/config/rigbyVariants';
import { useSettings } from '@/stores/settingsStore';

type Bank = Record<CompanionEvent, { e: Expression; t: string }[]>;

export const LINES: Bank = {
  greeting: [
    { e: 'happy', t: 'Welcome back, {name}! I kept your desk warm. By sitting on it. For hours.' },
    { e: 'excited', t: 'Mrrp! {name}! You\'re here! Pick a subject and let\'s make some brain wrinkles.' },
    { e: 'neutral', t: 'Hi {name}. Tip: open Study, pick a topic and press Teach Me. I do all the talking. My favourite.' },
    { e: 'encouraging', t: 'Small steps count. Even fifteen focused minutes moves you forward. Fifteen cat minutes is one nap, so... you\'re ahead.' },
    { e: 'happy', t: 'Oh hi! I wasn\'t napping. I was... resting my eyes. Strategically.' },
    { e: 'excited', t: 'Hello hello! Want a guide to anything? Press the little ? on my bubble and ask me.' },
    { e: 'thinking', t: 'Hmm, what should we learn today? I vote for something with snacks in it. No? Fine, your call.' },
    { e: 'celebrating', t: '{name} has entered the chat! *confetti noises* Okay, let\'s study.' },
  ],
  lesson_start: [
    { e: 'studying', t: 'Okay, {topic}! I\'ll walk you through it one piece at a time, straight from your file.' },
    { e: 'happy', t: 'Let\'s learn {topic}! Everything comes from your own file. I highlighted the important bits for you.' },
    { e: 'thinking', t: '{topic}... *puts on tiny glasses* Definitions first, then the rules, then examples. Watch for my tips under each part.' },
    { e: 'excited', t: '{topic}, ooh! I\'ve been looking forward to this one. Yellow words are key terms, wavy lines are the important stuff.' },
    { e: 'studying', t: 'Class is in session! Professor Whiskers presents: {topic}. Please hold your applause until the end.' },
  ],
  lesson_end: [
    { e: 'celebrating', t: 'Lesson done! Try a few practice problems while it\'s fresh. Strike while the brain is hot!' },
    { e: 'happy', t: 'Nice work getting through {topic}. Want to test yourself with Let Me Solve It?' },
    { e: 'excited', t: 'Finished! I\'m so proud I could knock something off a table. Celebrate responsibly, though. Go do a quiz.' },
    { e: 'celebrating', t: 'That\'s a wrap! Quick: what were the three most important ideas? If you can say them, you nailed it.' },
  ],
  correct: [
    { e: 'happy', t: 'Correct! That\'s exactly it.' },
    { e: 'excited', t: 'Yes! You got it!' },
    { e: 'encouraging', t: 'Right answer. Your process is getting cleaner.' },
    { e: 'happy', t: 'Purr-fect. On to the next one!' },
    { e: 'celebrating', t: 'Correct, and without hints. That\'s real understanding.' },
    { e: 'excited', t: 'Nailed it! I\'d give you a high five but my paws are very small.' },
    { e: 'happy', t: 'Correct! Your brain is doing the zoomies right now. I can tell.' },
    { e: 'celebrating', t: 'Yes yes yes! *happy tail wiggle*' },
    { e: 'encouraging', t: 'That\'s right! See? You knew more than you thought.' },
  ],
  incorrect: [
    { e: 'confused', t: 'Hmm, not quite. Look at the explanation and find where it went sideways.' },
    { e: 'disappointed', t: 'Close, but no. Check each step against the formula.' },
    { e: 'thinking', t: 'That one\'s tricky. What does the definition say?' },
    { e: 'encouraging', t: 'Mistakes show us exactly what to review. Let\'s look at it together.' },
    { e: 'confused', t: 'Oof. That answer took a wrong turn somewhere. Happens to me every time I chase a laser.' },
    { e: 'encouraging', t: 'Nope, but that\'s okay! Wrong answers in practice are free. In exams they cost money. Well, points.' },
    { e: 'thinking', t: 'Not this time. Read the explanation slowly. The "aha!" is hiding in there somewhere.' },
    { e: 'disappointed', t: 'Aw, so close! I believed in you. I still do. Mostly. Definitely. Yes.' },
  ],
  struggling: [
    { e: 'encouraging', t: 'A few misses in a row is normal. Try a hint first, then the full solution if you need it.' },
    { e: 'thinking', t: 'Maybe switch to Easy for a bit, or reread the Teach Me section on this.' },
    { e: 'encouraging', t: 'Deep breath. Even I fall off the couch sometimes. Then I act like I meant to. Try a hint!' },
    { e: 'thinking', t: 'This topic is being stubborn. Let\'s outsmart it: lesson first, then come back. It won\'t know what hit it.' },
  ],
  answer_streak: [
    { e: 'celebrating', t: '{n} in a row! You\'re on fire. Not literally. Please.' },
    { e: 'excited', t: '{n} right answers in a row! *victory zoomies*' },
    { e: 'celebrating', t: 'That\'s {n} straight! The questions are getting nervous.' },
  ],
  streak: [
    { e: 'celebrating', t: '{days}-day study streak! Consistency beats cramming.' },
    { e: 'excited', t: 'You\'re on a roll: {days} days in a row!' },
    { e: 'celebrating', t: '{days} days straight! That\'s more consistent than my nap schedule. And that\'s saying something.' },
  ],
  hint: [
    { e: 'thinking', t: 'Here\'s a nudge. Try the next step on your own.' },
    { e: 'encouraging', t: 'Hint unlocked. You\'re closer than you think.' },
    { e: 'thinking', t: '*slides hint across the table* You didn\'t get this from me.' },
    { e: 'happy', t: 'One hint, coming right up! Use it wisely, young grasshopper. Er, kitten.' },
  ],
  reveal: [
    { e: 'neutral', t: 'Here\'s the full solution. Read it, then try a similar problem without help.' },
    { e: 'studying', t: 'Study each step. Next time, see how far you get before peeking.' },
    { e: 'thinking', t: 'The answer is revealed! Now, the real test: could you do it again with your eyes closed? Okay, eyes open. But no peeking.' },
  ],
  practice_start: [
    { e: 'excited', t: 'Practice time! Answer at your own pace.' },
    { e: 'studying', t: 'Let\'s see what stuck. I\'ll explain anything you miss.' },
    { e: 'excited', t: 'Quiz mode! I\'ll be over here, cheering. Quietly. Mostly quietly.' },
    { e: 'happy', t: 'Ready, set, think! Remember: every answer comes with an explanation, so nothing is wasted.' },
  ],
  practice_end_good: [
    { e: 'celebrating', t: '{score}%! You really know this topic.' },
    { e: 'excited', t: 'Wow, {score}%. Try a harder difficulty next time?' },
    { e: 'celebrating', t: '{score}%?! Somebody call the newspaper. "Local Student Is A Genius," says local cat.' },
  ],
  practice_end_ok: [
    { e: 'happy', t: '{score}%. Solid. Review the ones you missed and you\'ll have it.' },
    { e: 'encouraging', t: '{score}%. Good progress. The ones you missed come back tomorrow, so nothing gets lost.' },
    { e: 'happy', t: '{score}%! Not bad at all. A little more practice and that number goes up. That\'s how numbers work. I think.' },
  ],
  practice_end_low: [
    { e: 'encouraging', t: '{score}%. That\'s okay, this shows what to study. Try Teach Me for this topic first.' },
    { e: 'disappointed', t: '{score}%... We\'ll get it. Let\'s go over the explanations together.' },
    { e: 'encouraging', t: '{score}%. Every expert started here. Probably. I wasn\'t there. But probably!' },
  ],
  achievement: [
    { e: 'celebrating', t: 'Achievement unlocked: {name}!' },
    { e: 'excited', t: 'You earned "{name}"! Nice.' },
    { e: 'celebrating', t: '"{name}"! Shiny! I\'d put it on the fridge if I could open the fridge.' },
  ],
  levelup: [
    { e: 'celebrating', t: 'Level {level}! Check the reward shop, something new might be there.' },
    { e: 'celebrating', t: 'LEVEL {level}! *does a little spin* *falls over* *gets up* I meant to do that.' },
  ],
  weak_topic: [
    { e: 'thinking', t: 'Your results say {topic} needs some love. Want to review it?' },
    { e: 'thinking', t: 'Psst. {topic} has been giving you trouble. Let\'s show it who\'s boss.' },
  ],
  import_done: [
    { e: 'celebrating', t: 'Done! "{name}" is a reviewer now: {topics} and {questions}. I read every page. Well, I sat on every page.' },
    { e: 'excited', t: 'Ooh, fresh reading! "{name}" is ready: lessons, {questions}, flashcards and games. Where do we start?' },
    { e: 'happy', t: 'All sorted! I turned "{name}" into lessons and {questions}. No pages were scratched in the process.' },
  ],
  import_part: [
    { e: 'excited', t: 'The first chapters of "{name}" are ready! Start with those, I\'ll keep turning pages in the background.' },
    { e: 'studying', t: 'Scanned pages take a moment, my paws are small. But the first chapters of "{name}" are ready to study!' },
  ],
  break: [
    { e: 'happy', t: 'Break time! Stretch, drink some water. Minigames are unlocked if you\'ve studied enough.' },
    { e: 'excited', t: 'Break! Stretch like a cat: front paws out, butt in the air. Trust me, it works.' },
  ],
  idle: [
    { e: 'neutral', t: 'Still there? The timer pauses when you\'re away, so no pressure.' },
    { e: 'studying', t: '...' },
    { e: 'thinking', t: 'Hello? *taps screen from the inside* Is this thing on?' },
  ],
  custom: [{ e: 'neutral', t: '' }],
};

/** Greetings that depend on the time of day, mixed in with the usual ones. */
const TIME_GREETINGS: { from: number; to: number; lines: { e: Expression; t: string }[] }[] = [
  { from: 5, to: 11, lines: [
    { e: 'happy', t: 'Good morning, {name}! Fresh brain, fresh start. I already had breakfast. And second breakfast.' },
    { e: 'excited', t: 'Morning study session? Look at you, early bird! I\'m more of an early... nap... cat.' },
  ] },
  { from: 11, to: 14, lines: [
    { e: 'happy', t: 'Lunchtime study, {name}? Bold. Make sure you eat something. Brains run on snacks.' },
  ] },
  { from: 14, to: 18, lines: [
    { e: 'neutral', t: 'Good afternoon, {name}! The perfect time for learning. And for sunbeams. Mostly sunbeams.' },
  ] },
  { from: 18, to: 22, lines: [
    { e: 'happy', t: 'Evening, {name}! A cozy study session before bed? My favourite kind.' },
  ] },
  { from: 22, to: 29, lines: [
    { e: 'thinking', t: 'It\'s pretty late, {name}. Study a little, then sleep. Sleep is when your brain saves what you learned!' },
    { e: 'studying', t: 'Night owl mode, huh? Cats approve. Just don\'t skip sleep, okay? Your memory needs it.' },
  ] },
];

/** Lines said with the evil laugh. Used occasionally for comic effect. */
export const EVIL_LINES = [
  'Hehehe... another wrong answer for my collection.',
  'Mwahaha! You thought the hard questions were over?',
  'Hehe... I hid the hardest question at the end.',
  'Bwahaha! Fine, fine. Here\'s the solution.',
  'Nyehehe... the timer is watching you.',
  "Mwahaha! Another mistake for my scrapbook. It's a very big scrapbook.",
  "Hehehe... I knew you'd pick that one. I know everything. Except where my tail goes.",
  'Bwahaha! The question wins this round. But the war is not over!',
];

export function fill(text: string, ctx: Record<string, string | number> = {}): string {
  return text.replace(/\{(\w+)\}/g, (_, k) => (ctx[k] !== undefined ? String(ctx[k]) : ''));
}

const lastPicked = new Map<string, number>();
export function pickLine(event: CompanionEvent, ctx: Record<string, string | number> = {}): DialogueLine {
  let options = LINES[event] ?? LINES.greeting;
  const variant = event === 'greeting' ? VARIANTS[useSettings.getState().settings.rigby.skin] : undefined;
  // a variant greets you in its own voice about a third of the time
  if (variant && variant.greetings.length && Math.random() < 0.35) options = variant.greetings;
  else if (event === 'greeting' && Math.random() < 0.4) {
    const h = new Date().getHours();
    const hour = h < 5 ? h + 24 : h;
    const slot = TIME_GREETINGS.find((g) => hour >= g.from && hour < g.to);
    if (slot) options = slot.lines;
  }
  let i = Math.floor(Math.random() * options.length);
  if (options.length > 1 && lastPicked.get(event) === i) i = (i + 1) % options.length;
  lastPicked.set(event, i);
  const o = options[i];
  return { expression: o.e, text: fill(o.t, ctx) };
}
