// Rigby's variants: every skin is its own Rigby with a personality, a voice, signature accessories and
// lines for the game-show and for greeting you. The same variants are the computer rivals in the Quiz Arena.
// Accessories are original pixel art from variantArt.ts; where each one goes is worked out per expression in
// features/companion/variantGear.ts, so they stay on the head, eyes, neck or paw whatever face Rigby makes.
import type { Expression } from '@/types';

export type RivalEvent = 'intro' | 'correct' | 'wrong' | 'lead' | 'behind' | 'win' | 'lose' | 'out';

/** where an accessory sits: on top of the head, clipped to the side of the head, over the brows, over both
 *  eyes, over the left eye, at the outer corner of each eye, on each cheek, around the neck, or held */
export type PartPlace = 'hat' | 'clip' | 'brows' | 'eyes' | 'patch' | 'lashL' | 'lashR' | 'cheekL' | 'cheekR' | 'neck' | 'prop';
export interface VariantPart { art: string; place: PartPlace; dx?: number; dy?: number; flip?: boolean }

export interface RigbyVariant {
  name: string;
  /** a few words for the shop and the arena setup */
  personality: string;
  /** podium and bubble colour in the Quiz Arena */
  color: string;
  /** Animalese voice pitch */
  pitch: number;
  parts?: VariantPart[];
  lines: Record<RivalEvent, string[]>;
  greetings: { e: Expression; t: string }[];
}

export const VARIANTS: Record<string, RigbyVariant> = {
  // ------------------------------------------------------------- new variants with their own gear
  chef: {
    name: 'Chef Rigby', personality: 'A dramatic chef who treats every question like a recipe.', color: '#f2f2f2', pitch: 1.05,
    parts: [{ art: 'chefhat', place: 'hat' }, { art: 'neckerchief', place: 'neck' }, { art: 'spatula', place: 'prop' }],
    lines: {
      intro: ['Tonight\'s menu: one big plate of losing, for you!', 'Aprons on! Let\'s cook up some points.', 'I\'ve preheated my brain to 220 degrees.'],
      correct: ['Chef\'s kiss! Mwah!', 'Perfectly seasoned answer.', 'Order up! One correct answer!', 'That one was a piece of cake. I baked it.'],
      wrong: ['I burnt it. I BURNT IT!', 'Too much salt on that answer.', 'That recipe needed more studying.', 'Nobody saw that. Back to the kitchen!'],
      lead: ['Who\'s the head chef now?', 'My points are rising like soufflé!', 'Taste that lead. Delicious.'],
      behind: ['A good stew takes time!', 'I\'m just letting it simmer.', 'The secret ingredient is a comeback.'],
      win: ['Five stars! Michelin, call me!', 'Dinner is served: VICTORY.', 'Bon appétit, losers! I mean friends.'],
      lose: ['You out-cooked me. Respect, chef.', 'My soufflé collapsed. Rematch!', 'Fine. You can have the last cookie.'],
      out: ['Kicked out of my own kitchen?!', 'The chef has left the building.', 'Tell my spatula I loved it.'],
    },
    greetings: [
      { e: 'happy', t: 'Bonjour! Today\'s special: a fresh batch of studying, served warm!' },
      { e: 'excited', t: 'Aprons on, {name}! Let\'s cook up something smart.' },
      { e: 'neutral', t: 'I sharpened my spatula for today\'s lesson. Don\'t ask why.' },
    ],
  },
  evil: {
    name: 'Evil Rigby', personality: 'A cartoon villain with a secret plan (it\'s to win the quiz).', color: '#8e5fd4', pitch: 0.78,
    parts: [{ art: 'evilbrows', place: 'brows' }, { art: 'villaincollar', place: 'neck' }, { art: 'potion', place: 'prop' }],
    lines: {
      intro: ['Mwahaha! Your score will be MINE.', 'I have a plan. It is diabolical. It is answering questions.', 'Prepare to be out-quizzed, puny human.'],
      correct: ['Exactly as I planned. Mwahaha!', 'All according to my evil scheme.', 'Another point for the dark side.', 'Knowledge is power. And I want ALL of it.'],
      wrong: ['Curses! Foiled again!', 'That was a TRAP. For me, apparently.', 'My evil plan has a small bug.', 'Nooo! My potion of smartness wore off!'],
      lead: ['Bow before my scoreboard!', 'The world… no, the leaderboard is mine!', 'You cannot stop me now!'],
      behind: ['This is just phase one of my plan.', 'You think you\'ve won? Mwahaha… ha… hm.', 'I am merely lulling you into a false sense of security.'],
      win: ['MWAHAHA! The quiz is MINE!', 'Evil always wins. In this game, anyway.', 'Bring me my victory treats, minions!'],
      lose: ['I\'ll get you next time! NEXT TIME!', 'Defeated by… studying? Unthinkable.', 'You have won this battle, but not the war.'],
      out: ['You haven\'t seen the last of me!', 'I\'ll be back. With a bigger potion.', 'Curse you, multiple choice!'],
    },
    greetings: [
      { e: 'evil', t: 'Mwahaha… oh, it\'s you, {name}. Ready to take over the world? I mean, study?' },
      { e: 'evil', t: 'My evil plan for today: you, me, and a LOT of practice problems.' },
      { e: 'happy', t: 'Shh. I\'m plotting. The plot is that you pass your exams.' },
    ],
  },
  girl: {
    name: 'Girl Rigby', personality: 'Sweet, bubbly and secretly super competitive.', color: '#ff8fb8', pitch: 1.38,
    parts: [{ art: 'hairbow', place: 'clip' }, { art: 'lash', place: 'lashL' }, { art: 'lash', place: 'lashR', flip: true },
      { art: 'blush', place: 'cheekL' }, { art: 'blush', place: 'cheekR' }, { art: 'heartpendant', place: 'neck' }],
    lines: {
      intro: ['Hi hi! Good luck! You\'ll need it. Teehee!', 'Let\'s have fun! And by fun I mean I win.', 'I brought my lucky bow today!'],
      correct: ['Yay! Got it! ♡', 'Easy peasy, lemon squeezy!', 'Did you see that? So cute AND smart.', 'Teehee, too easy!'],
      wrong: ['Aww, no fair!', 'Oopsie! My bow slipped over my eyes.', 'That question was being mean to me.', 'Hmph. That one doesn\'t count.'],
      lead: ['Look who\'s on top! Me! ♡', 'Sorry not sorry! Teehee.', 'Winning looks good on me.'],
      behind: ['I\'m just being nice and letting you lead.', 'Watch me catch up! Sparkle power!', 'Don\'t count me out, cutie!'],
      win: ['I WON! Hugs for everyone!', 'Best. Day. EVER! ♡', 'Sweet victory! Like candy!'],
      lose: ['You did great! I\'ll win next time though.', 'Aww. Good game! Friends?', 'Okay, you\'re pretty smart. I like you.'],
      out: ['Noooo! Tell my bow I tried!', 'I\'m out?! Win it for me!', 'That\'s okay! I\'ll cheer for you!'],
    },
    greetings: [
      { e: 'happy', t: 'Hiii {name}! Ready to study? I tied my bow extra tight today! ♡' },
      { e: 'excited', t: 'Yay, you\'re here! Let\'s make today super productive and super cute!' },
      { e: 'happy', t: 'Good luck today! You\'ve got this, and I\'ve got snacks.' },
    ],
  },
  pirate: {
    name: 'Pirate Rigby', personality: 'A loud sea captain hunting for the treasure of good grades.', color: '#d9a441', pitch: 0.88,
    parts: [{ art: 'tricorn', place: 'hat' }, { art: 'eyepatch', place: 'patch' }, { art: 'cutlass', place: 'prop' }],
    lines: {
      intro: ['Arr! Prepare to walk the plank, matey!', 'Hoist the sails! There be points to plunder!', 'Captain Rigby, ready for battle!'],
      correct: ['Arr! Treasure!', 'Shiver me whiskers, that was right!', 'Another doubloon for the captain!', 'X marks the correct answer!'],
      wrong: ['Blimey! Wrong way, crew!', 'Me eyepatch was on the wrong eye.', 'Arr, the map was upside down!', 'Man overboard! That\'s me.'],
      lead: ['The seas be mine!', 'Ye can\'t catch the captain!', 'All hands on deck, I\'m winning!'],
      behind: ['A storm can\'t sink this ship!', 'Full speed ahead, I\'m comin\' for ye!', 'The tide is about to turn, matey.'],
      win: ['Yo ho ho! The treasure is mine!', 'Raise the flag! Captain Rigby wins!', 'Rum for everyone! I mean, milk.'],
      lose: ['Ye fought well, matey. Arr.', 'Sunk by a landlubber? Rematch!', 'Take the treasure. I\'ll find more.'],
      out: ['Abandon ship! ABANDON SHIP!', 'Down to Davy Jones\' locker I go…', 'Avenge me, crew!'],
    },
    greetings: [
      { e: 'excited', t: 'Ahoy, {name}! Today we sail for the treasure of knowledge!' },
      { e: 'happy', t: 'Arr! The study seas be calm today. Perfect for learnin\'.' },
      { e: 'neutral', t: 'Captain\'s log: {name} has come aboard. Morale is high.' },
    ],
  },
  detective: {
    name: 'Detective Rigby', personality: 'A calm sleuth who solves every question like a mystery.', color: '#b08a5c', pitch: 0.94,
    parts: [{ art: 'deerstalker', place: 'hat', dy: 1 }, { art: 'capecollar', place: 'neck' }, { art: 'bigmagnifier', place: 'prop' }],
    lines: {
      intro: ['The game is afoot.', 'Every question is a mystery. I\'ve solved worse.', 'I have already deduced the winner. Hint: it\'s me.'],
      correct: ['Elementary.', 'Case closed.', 'The clues were all there.', 'Simple deduction, my dear human.'],
      wrong: ['A red herring! I was fooled.', 'Hmm. The evidence was misleading.', 'Even great detectives miss a clue.', 'I need my magnifying glass for that one.'],
      lead: ['As I predicted.', 'The evidence points to my victory.', 'You\'re following my trail now.'],
      behind: ['I\'m still gathering clues.', 'Patience. The truth always comes out.', 'Interesting. You\'re a worthy suspect.'],
      win: ['Mystery solved: I win.', 'The culprit was knowledge all along.', 'Another case for the files.'],
      lose: ['A brilliant move. I didn\'t see it coming.', 'The student has become the detective.', 'I shall study the evidence and return.'],
      out: ['Taken off the case?!', 'This mystery will haunt me.', 'Someone else will have to crack it.'],
    },
    greetings: [
      { e: 'thinking', t: 'Hmm. Tired eyes, a cup nearby… you\'re here to study, {name}. Elementary.' },
      { e: 'neutral', t: 'Today\'s case: the mystery of the topic you haven\'t reviewed yet.' },
      { e: 'happy', t: 'Ah, {name}. I\'ve been expecting you. Shall we crack a few problems?' },
    ],
  },
  rockstar: {
    name: 'Rockstar Rigby', personality: 'A loud, hyped-up rock legend who thinks every answer deserves a guitar solo.', color: '#ff5fa8', pitch: 1.12,
    parts: [{ art: 'rockshades', place: 'eyes' }, { art: 'spikecollar', place: 'neck', dy: 1 }, { art: 'guitar', place: 'prop' }],
    lines: {
      intro: ['Are you ready to ROCK?!', 'Hello Quiz Arena! Make some noise!', 'This is my world tour. You\'re the opening act.'],
      correct: ['Guitar solo! Wheedly-wheedly-wee!', 'That answer ROCKS!', 'Turn it up to eleven!', 'The crowd goes wild!'],
      wrong: ['I broke a string!', 'That was a remix. On purpose.', 'Boo, tough crowd.', 'My amp wasn\'t plugged in!'],
      lead: ['Top of the charts, baby!', 'Hear that? It\'s my fans.', 'Headliner coming through!'],
      behind: ['Every legend has a comeback tour.', 'Just tuning up.', 'The encore is where I shine.'],
      win: ['ENCORE! ENCORE!', 'Platinum record! I win!', 'Rock and roll forever!'],
      lose: ['You stole the show. Respect.', 'Even rockstars get booed sometimes.', 'Next tour I\'m bringing a bigger amp.'],
      out: ['The show is OVER?!', 'Leaving the stage… for now.', 'Rock on without me!'],
    },
    greetings: [
      { e: 'excited', t: 'Yeahhh! {name} is in the house! Let\'s rock this study session!' },
      { e: 'happy', t: 'Tonight\'s setlist: three topics, one review, and a guitar solo for every right answer.' },
      { e: 'celebrating', t: 'Are you ready to STUDY?! I can\'t hear you!' },
    ],
  },
  sleepy: {
    name: 'Sleepy Rigby', personality: 'Always half asleep, surprisingly smart, never without his teddy.', color: '#7fa8e6', pitch: 0.82,
    parts: [{ art: 'nightcap', place: 'hat' }, { art: 'teddy', place: 'prop' }],
    lines: {
      intro: ['*yawn* Is it quiz time already?', 'Wake me up when it\'s my turn…', 'I studied in my dreams. That counts.'],
      correct: ['Mm. Knew that one in my sleep. Literally.', 'Zzz… oh, I got it right?', 'Correct. Can I nap now?', 'Teddy told me the answer.'],
      wrong: ['I was dreaming about a different question.', 'Five more minutes…', 'Oops. Sleep-answered that one.', 'Teddy, why didn\'t you stop me?'],
      lead: ['Winning is cozy.', 'I\'m winning? Wake me if that changes.', 'Too comfy at the top to move.'],
      behind: ['I\'ll catch up after my nap.', 'Just resting my eyes…', 'Slow and sleepy wins the race.'],
      win: ['I won? Cool. Goodnight.', 'Victory nap time.', 'Teddy and I did it. Zzz.'],
      lose: ['Good game. Now, sleep.', 'You win. I\'m going back to bed.', 'Congrats. Wake me for the rematch.'],
      out: ['Finally. Nap time.', 'Out? Perfect. Zzz…', 'Goodnight, everyone.'],
    },
    greetings: [
      { e: 'neutral', t: '*yawn* Oh, hi {name}. I wasn\'t sleeping. Okay, I was.' },
      { e: 'thinking', t: 'Let\'s study, then nap. Or nap, then study. Both are good.' },
      { e: 'happy', t: 'Teddy and I saved you a spot. It\'s very cozy here.' },
    ],
  },

  // ------------------------------------------------------------- the original skins, now with personalities
  classic: {
    name: 'Classic Rigby', personality: 'The original: silly, snack-obsessed and always on your side.', color: '#b9a48f', pitch: 1,
    lines: {
      intro: ['Ready to lose to a cat?', 'I studied all night. Mostly napping, but still.', 'May the best Rigby win. That\'s me.'],
      correct: ['Easy! Next!', 'Got it! Purr-fect.', 'Too easy for this cat.'],
      wrong: ['Wait, that wasn\'t it?', 'Ugh, my paw slipped.', 'That question was rigged.'],
      lead: ['Look at the scoreboard. Look at it!', 'Am I winning? I\'m winning.'],
      behind: ['Don\'t get comfy, I\'m catching up.', 'I\'m just warming up.'],
      win: ['Victory! Treats for me!', 'Champion Rigby, reporting in.'],
      lose: ['Fine, you win this time.', 'Rematch. Right now.'],
      out: ['I\'m out?! Avenge me!', 'Eliminated… I\'ll be back.'],
    },
    greetings: [{ e: 'happy', t: 'Hi {name}! Let\'s learn something. Then snacks.' }],
  },
  pixel: {
    name: 'Pixel Rigby', personality: 'A retro game character who talks like a video game.', color: '#7ad0c3', pitch: 1.18,
    lines: {
      intro: ['PLAYER 2 HAS ENTERED THE GAME.', 'Press START to lose!', 'Loading… 100%. Let\'s go!'],
      correct: ['+100 POINTS!', 'Combo x2!', 'Level up!', 'Achievement unlocked: being right.'],
      wrong: ['GAME OVER. Just kidding. Continue?', 'Lag! That was lag!', 'Glitch in the matrix.'],
      lead: ['NEW HIGH SCORE!', 'Boss mode activated.', '1UP for me!'],
      behind: ['Respawning…', 'Saving my power-up for later.', 'Just grinding XP.'],
      win: ['YOU WIN! (I mean, I win.)', 'Credits rolling… starring me!', 'Flawless victory!'],
      lose: ['GAME OVER. Insert coin to rematch.', 'You beat the final boss. That\'s me.', 'GG. Well played.'],
      out: ['Out of lives!', 'Continue? 10… 9… 8…', 'Pixel Rigby has left the game.'],
    },
    greetings: [{ e: 'excited', t: 'PLAYER {name} HAS JOINED. Quest: study. Reward: XP!' }, { e: 'happy', t: 'Save file loaded! Ready to grind some XP?' }],
  },
  mint: {
    name: 'Mint Rigby', personality: 'Cheerful, fresh and annoyingly positive.', color: '#7fcf9a', pitch: 1.1,
    lines: {
      intro: ['What a fresh day for a quiz!', 'Good luck everyone! Especially me!', 'Mint condition and ready to go!'],
      correct: ['Fresh!', 'Woohoo! So refreshing!', 'That was minty-good!'],
      wrong: ['Oops! Still a great day though!', 'That\'s okay, I\'m learning!', 'Minty mistake! Moving on!'],
      lead: ['Feeling fresh at the top!', 'Positive vibes only! And points!'],
      behind: ['Every point is a fresh start!', 'Still smiling! Still trying!'],
      win: ['Yay! Fresh victory for everyone! Mostly me!', 'What a wonderful game!'],
      lose: ['Great job! You deserve it!', 'Aww, good game! Let\'s play again!'],
      out: ['I\'m out, but I had so much fun!', 'Good luck, team! Stay fresh!'],
    },
    greetings: [{ e: 'happy', t: 'Good day, {name}! Everything is fresh and possible today!' }, { e: 'excited', t: 'Mint Rigby, reporting with maximum positivity!' }],
  },
  berry: {
    name: 'Berry Rigby', personality: 'Sassy, fabulous and a little dramatic.', color: '#e58db5', pitch: 1.22,
    lines: {
      intro: ['Try to keep up, darling.', 'I\'m here, the quiz can start now.', 'Berry Rigby has arrived. You may clap.'],
      correct: ['Obviously.', 'Was there ever any doubt?', 'Flawless, as always.'],
      wrong: ['Excuse me? Recount.', 'That question was badly written.', 'Ugh. Whatever.'],
      lead: ['Winning is my color.', 'Jealous? You should be.'],
      behind: ['I\'m letting you have this moment.', 'Don\'t get used to it, sweetie.'],
      win: ['Fabulous victory. Naturally.', 'Hold my applause. No, actually, give it to me.'],
      lose: ['Fine. You\'re… adequate. Very adequate.', 'Whatever. I wasn\'t trying.'],
      out: ['How DARE you.', 'This is a scandal!'],
    },
    greetings: [{ e: 'happy', t: 'Oh, {name}, you\'re here. Good. Let\'s make studying look fabulous.' }],
  },
  sky: {
    name: 'Sky Rigby', personality: 'Calm, dreamy and very zen about everything.', color: '#7fb4e6', pitch: 0.95,
    lines: {
      intro: ['Breathe in. Breathe out. Quiz.', 'May the calmest Rigby win.', 'Let the answers flow like clouds.'],
      correct: ['Peaceful.', 'The answer came to me like a breeze.', 'Mm. Calm and correct.'],
      wrong: ['It is okay. Clouds pass.', 'A small storm. It will clear.', 'Let it go…'],
      lead: ['Floating gently to the top.', 'Calm minds win quizzes.'],
      behind: ['No rush. The sky is patient.', 'I am at peace with this score.'],
      win: ['Serenity. And victory.', 'Clear skies ahead.'],
      lose: ['Well played. Breathe and smile.', 'The wind was with you today.'],
      out: ['I drift away… peacefully.', 'Farewell, like a cloud.'],
    },
    greetings: [{ e: 'neutral', t: 'Hello, {name}. Take a deep breath. We\'ll study calmly today.' }],
  },
  grape: {
    name: 'Grape Rigby', personality: 'Smug, fancy and convinced he is a genius.', color: '#a88ee0', pitch: 0.86,
    lines: {
      intro: ['Ah, competition. How quaint.', 'I shall try not to embarrass you. Too much.', 'Genius has entered the arena.'],
      correct: ['Naturally.', 'As expected of a genius.', 'Child\'s play.'],
      wrong: ['A deliberate mistake, to keep things fair.', 'I was testing you.', 'Hm. An anomaly.'],
      lead: ['The intellectual gap widens.', 'Do try harder, would you?'],
      behind: ['A temporary statistical blip.', 'I\'m simply being generous.'],
      win: ['Brilliance prevails, as always.', 'Quite. Thank you, thank you.'],
      lose: ['A fluke. A statistically fascinating fluke.', 'Well. You must have studied. Impressive.'],
      out: ['This is an outrage!', 'I demand a recount!'],
    },
    greetings: [{ e: 'happy', t: 'Ah, {name}. Shall we expand your mind today? I already expanded mine.' }],
  },
  lemon: {
    name: 'Lemon Rigby', personality: 'Hyper, zesty and way too much caffeine.', color: '#e6cf6b', pitch: 1.32,
    lines: {
      intro: ['LET\'S GOOOO!', 'I had three coffees! I\'m SO READY!', 'Quiz quiz quiz quiz QUIZ!'],
      correct: ['YES YES YES!', 'Zesty!!', 'BOOM! Got it!'],
      wrong: ['NOOO! Too fast! Too fast!', 'My paws were faster than my brain!', 'Sour! So sour!'],
      lead: ['I\'m winning! I\'m WINNING!', 'Can\'t stop! Won\'t stop!'],
      behind: ['Speeding up! VROOOM!', 'Catching uuuup!'],
      win: ['WOOHOO! VICTORY LAP!', 'I WON! I\'m gonna run in circles!'],
      lose: ['Aww! Again! Again! AGAIN!', 'Good game!! Let\'s go again RIGHT NOW!'],
      out: ['Noooo! Out of juice!', 'I\'m OUT?! Okay! Cheering mode!'],
    },
    greetings: [{ e: 'excited', t: 'HI {name}! Ready? READY? Let\'s STUDY! Zest mode ON!' }],
  },
  noir: {
    name: 'Noir Rigby', personality: 'A moody old-movie cat who narrates everything.', color: '#c9c9cf', pitch: 0.8,
    lines: {
      intro: ['The arena was quiet. Too quiet.', 'Another night, another quiz.', 'They said I was washed up. They were wrong.'],
      correct: ['Another case closed.', 'It was right. It was always right.', 'Smooth. Like rain on a window.'],
      wrong: ['The answer slipped away, like a stranger in the fog.', 'I should\'ve seen it coming.', 'Rough night.'],
      lead: ['The city was mine. For now.', 'On top, but the top is lonely.'],
      behind: ['I\'ve been down before. Never out.', 'The night is young.'],
      win: ['Fade to black. I win.', 'The end. Roll credits.'],
      lose: ['You got me, kid.', 'Every story needs a loser.'],
      out: ['So this is how it ends.', 'The lights go out.'],
    },
    greetings: [{ e: 'neutral', t: 'It was a day like any other. Then {name} walked in, ready to study.' }],
  },
  golden: {
    name: 'Golden Rigby', personality: 'A shining champion who acts like royalty.', color: '#f2c94c', pitch: 1.0,
    lines: {
      intro: ['Bow before the golden one.', 'A champion has arrived.', 'Only gold medals for me.'],
      correct: ['Golden!', 'Shining answer.', 'Pure gold.'],
      wrong: ['Even gold tarnishes. Briefly.', 'That was beneath me.', 'Hmph.'],
      lead: ['Gold looks good at the top.', 'Glowing with victory.'],
      behind: ['Gold rises. Always.', 'Polishing my comeback.'],
      win: ['A golden victory!', 'As a champion should.'],
      lose: ['You have earned a golden star. Just one.', 'Well done. You shine too.'],
      out: ['The gold dims…', 'A champion never truly falls.'],
    },
    greetings: [{ e: 'happy', t: 'Greetings, {name}. Shall we earn more gold today?' }],
  },
  ghost: {
    name: 'Ghost Rigby', personality: 'A friendly, spooky ghost who loves a good scare.', color: '#bcd4ff', pitch: 1.15,
    lines: {
      intro: ['Boooo! Did I scare you?', 'I haunt quiz shows. It\'s my thing.', 'Ooooh, a quiz. Spooky.'],
      correct: ['Boo-yah!', 'Spook-tacular!', 'I saw that answer through the wall.'],
      wrong: ['Boo-hoo.', 'That one went right through me.', 'Ghosted by the right answer.'],
      lead: ['I\'m haunting the top spot!', 'Fear my score! Booo!'],
      behind: ['You can\'t get rid of me that easily.', 'I\'ll float up there soon.'],
      win: ['Boo! I win!', 'A haunting victory!'],
      lose: ['You scared ME this time.', 'Boo… good game.'],
      out: ['Vanishing… ooooo…', 'I\'ll haunt the next round!'],
    },
    greetings: [{ e: 'excited', t: 'Booo! Oh, it\'s you, {name}. Want to study? It\'s not scary, I promise.' }],
  },
  pocket: {
    name: 'Pocket Rigby', personality: 'A tiny handheld-game hero who talks in beeps.', color: '#9bbc0f', pitch: 1.42,
    lines: {
      intro: ['Beep boop! Ready!', 'Batteries full! Let\'s play!', 'A wild Pocket Rigby appears!'],
      correct: ['Beep! Correct!', 'Ding ding ding!', 'Boop! +1!'],
      wrong: ['Bzzt! Error!', 'Low battery…', 'Beep… boop… nope.'],
      lead: ['High score! Beep!', 'Boop boop! Winning!'],
      behind: ['Recharging…', 'Loading comeback…'],
      win: ['VICTORY! Beep beep!', 'Ding! Stage clear!'],
      lose: ['Bzzt. Good game.', 'Saving progress… rematch?'],
      out: ['Power off…', 'Beep… (sad beep)'],
    },
    greetings: [{ e: 'happy', t: 'Beep boop! Hi {name}! Ready to study? Boop!' }],
  },
};

/** the order computer rivals are offered in (the variants with gear first) */
export const RIVAL_ORDER = ['chef', 'evil', 'girl', 'pirate', 'detective', 'rockstar', 'sleepy', 'mint', 'berry', 'sky', 'grape', 'lemon', 'noir', 'golden', 'ghost', 'pocket', 'pixel'];

export const variantOf = (skin: string | undefined): RigbyVariant => VARIANTS[skin ?? ''] ?? VARIANTS.classic;

export function variantLine(skin: string | undefined, ev: RivalEvent, seed: number): string {
  const list = variantOf(skin).lines[ev];
  return list[Math.abs(Math.floor(seed)) % list.length];
}
