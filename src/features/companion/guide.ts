// Rigby's guide: a small, searchable handbook of what every part of the app does, written in his voice.
// Everything here describes the app itself (never course content), so it needs no references.
// Search is plain keyword scoring on this list: nothing is sent anywhere.
import { tokenize } from '@/features/reference_library/search';

export interface GuideEntry {
  id: string;
  /** what the person might be looking for, as a question */
  title: string;
  /** extra words people might type */
  keywords: string[];
  /** what Rigby says, one speech bubble per string */
  say: string[];
  /** short how-to steps shown in the panel */
  steps?: string[];
  /** where "Take me there" goes */
  appId?: string;
  props?: Record<string, unknown>;
  /** special actions instead of (or as well as) an app */
  action?: 'joke' | 'fact';
  group: 'Learn' | 'Tools' | 'Play' | 'You' | 'Rigby';
}

export const GUIDE: GuideEntry[] = [
  // ---------- Rigby himself ----------
  {
    id: 'what-can-you-do', group: 'Rigby', title: 'What can you do, Rigby?', keywords: ['help', 'features', 'everything', 'about', 'app', 'guide', 'start', 'what', 'tour', 'overview', 'begin', 'new'],
    say: [
      'What can I do? Besides looking adorable? Plenty! Give me any file and I turn it into a reviewer: lessons, quizzes, flashcards, problems and games. Then I cheer very loudly.',
      'The board has five pages: Today, Learn, Tools, Play and You. Learn is where the studying happens. Play is where the fun is, once you\'ve earned it. Hehe.',
      'Stuck anywhere? Ask me here, any time. Press Ctrl + / or click the little ? on my speech bubble.',
    ],
    steps: ['Start: press Add files at the top of the board', 'Learn: Study, Practice, Subjects, My Files', 'Tools: Solvers, Calculator, Timer, Notes, Music', 'Play: Quiz Arena, Minigames, Rewards, Cozy Store', 'You: Progress, Progress Board, Companion, Settings'],
  },
  {
    id: 'who-are-you', group: 'Rigby', title: 'Who are you?', keywords: ['rigby', 'who', 'name', 'cat', 'companion', 'you', 'yourself', 'personality'],
    say: [
      'I\'m Rigby! Professional study cat, part-time napper, full-time snack inspector.',
      'I\'m a scripted character, so I only say lines that were written for me. When I teach, I stick to what your own files say and I show you the page.',
      'You can rename me, change my voice, or dress me up in the Companion page. I recommend the hat. I always recommend the hat.',
    ],
    appId: 'companion',
  },
  { id: 'joke', group: 'Rigby', title: 'Tell me a joke', keywords: ['joke', 'funny', 'laugh', 'pun', 'bored', 'silly'], say: [], action: 'joke' },
  { id: 'fact', group: 'Rigby', title: 'Tell me a fun fact', keywords: ['fact', 'fun', 'trivia', 'interesting', 'random', 'didyouknow'], say: [], action: 'fact' },
  {
    id: 'rename', group: 'Rigby', title: 'How do I rename Rigby or change his voice?', keywords: ['rename', 'name', 'voice', 'pitch', 'sound', 'animalese', 'talk', 'speed', 'text', 'mute'],
    say: ['You can call me whatever you like on the Companion page. I\'ll still answer to "snack time".', 'There you can also change my voice pitch and how fast my text appears, or turn the Animalese voice off.'],
    steps: ['Open Companion (You page, or the phone)', 'Type a new name and click away', 'Use the Voice pitch and Text speed sliders'],
    appId: 'companion',
  },
  {
    id: 'quiet', group: 'Rigby', title: 'How do I make Rigby talk less?', keywords: ['quiet', 'stop', 'annoying', 'less', 'chatter', 'shut', 'silence', 'tips', 'off', 'hide', 'disable', 'evil', 'laugh'],
    say: ['Rude! ...Fine. Settings › Companion lets you turn off my jokes on the board, my tips inside each page, and my evil laugh.', 'Right-click me on the board to tuck me away, and click again to bring me back. I\'ll be sulking quietly.'],
    steps: ['Settings › Companion', 'Turn off "Fun facts and silly jokes" or "Tips and guides in each page"', 'Or right-click Rigby on the board to tuck him away'],
    appId: 'settings', props: { tab: 'companion' },
  },
  {
    id: 'outfit', group: 'Rigby', title: 'How do I dress up Rigby?', keywords: ['outfit', 'hat', 'skin', 'dress', 'clothes', 'costume', 'gear', 'cosmetic', 'look'],
    say: ['Fashion! Spend study coins on my hats, faces, scarves and props in the Cozy Store, then equip them in Rewards.', 'Every reward is just for looks, so you never have to buy anything to keep learning.'],
    appId: 'store',
  },

  // ---------- Learn ----------
  {
    id: 'add-files', group: 'Learn', title: 'How do I make a reviewer from a file?', keywords: ['add', 'import', 'upload', 'open', 'make', 'create', 'new', 'pdf', 'word', 'docx', 'powerpoint', 'pptx', 'slides', 'excel', 'photo', 'picture', 'image', 'scan', 'epub', 'zip', 'paste', 'text', 'drop', 'anki', 'website', 'reviewer', 'start'],
    say: [
      'Press Add files, or just drop files anywhere on me. I read PDFs, Word, PowerPoint, Excel, photos of pages, e-books, web pages, notes, Anki decks and zip files full of all that.',
      'A minute later you have lessons, practice questions, flashcards and games. It all happens on this device. No uploading, paw promise.',
    ],
    steps: ['Press Add files at the top of the board', 'Choose files or a folder, drop them in, or paste your notes', 'Pick a subject, or type a new name', 'Press the button and let me read'],
    appId: 'library',
  },
  {
    id: 'answer-key', group: 'Learn', title: 'My quiz file has no answers. What now?', keywords: ['answer', 'key', 'answers', 'solution', 'quiz', 'exam', 'past', 'missing', 'wait', 'waiting', 'match'],
    say: [
      'Add the answer key too! A separate file is fine. I match it with the quiz by its title and the numbers, and the waiting questions become practice questions.',
      'Until then you can read those questions in the lesson. I never make up an answer. I have a reputation to protect.',
    ],
    steps: ['Add the quiz', 'Add the answer key to the same subject', 'The questions show up in Practice by themselves'],
    appId: 'library',
  },
  {
    id: 'teach-me', group: 'Learn', title: 'How do lessons work (Teach Me)?', keywords: ['lesson', 'teach', 'learn', 'study', 'module', 'read', 'topic', 'explain', 'lecture', 'review', 'reviewer'],
    say: [
      'Teach Me walks you through a topic one section at a time: what it covers, the key ideas, examples and the pictures and tables from your file.',
      'I highlight the key terms and the most important lines, and I leave you a tip on every section. Press "What\'s important?" and I\'ll point at the big ideas.',
      'Finish a lesson for XP and coins. Only the first time though, I\'m generous but not THAT generous.',
    ],
    steps: ['Open Study › Teach Me', 'Pick a subject and a topic on the left', 'Go through the sections with Next ▸ or the arrow keys', 'Press "Finish lesson" at the end'],
    appId: 'study', props: { tab: 'teach' },
  },
  {
    id: 'highlights', group: 'Learn', title: 'What are the highlights and tips in lessons?', keywords: ['highlight', 'important', 'key', 'concept', 'tip', 'mark', 'yellow', 'focus', 'main', 'idea'],
    say: [
      'In a lesson I mark the key terms in yellow and underline the sentences that matter most. These are definitions, rules and anything your file calls important.',
      'Click "What\'s important?" in my corner under the lesson and I\'ll go through them with you, one by one. You can turn the highlights off there too, if you like a clean page.',
    ],
    appId: 'study', props: { tab: 'teach' },
  },
  {
    id: 'ask', group: 'Learn', title: 'How do I ask a question about my files?', keywords: ['ask', 'question', 'answer', 'search', 'find', 'meaning', 'define', 'definition', 'what', 'explain'],
    say: [
      'Answer My Question searches your own files and answers with the exact page. When your files don\'t say it, I tell you so. I don\'t make things up.',
      'Pick a mode: Quick, Guided, Source-based, Explain simply or Example. Same question, different flavour.',
    ],
    steps: ['Open Study › Answer My Question', 'Type a question, like "What is a buffer?"', 'Pick an answer mode', 'Click a source tag to see the page itself'],
    appId: 'study', props: { tab: 'ask' },
  },
  {
    id: 'solve', group: 'Learn', title: 'How does Let Me Solve It work?', keywords: ['solve', 'problem', 'steps', 'step', 'hint', 'check', 'work', 'solution', 'independent', 'myself'],
    say: [
      'Let Me Solve It gives you a problem and checks each of your steps, so you know exactly where things went sideways.',
      'Hints come one at a time. Solve it without any and it counts as an independent solve, which is the best kind. I\'ll be very proud. Unbearably proud.',
    ],
    steps: ['Open Study › Let Me Solve It', 'Pick a topic and a difficulty, or one kind of problem', 'Type each step, or just the final answer', 'Use Hint only if you\'re really stuck'],
    appId: 'study', props: { tab: 'solve' },
  },
  {
    id: 'practice', group: 'Learn', title: 'How do I take a practice quiz?', keywords: ['practice', 'quiz', 'test', 'exam', 'questions', 'multiple', 'choice', 'true', 'false', 'enumeration', 'difficulty', 'adaptive', 'drill'],
    say: [
      'Practice builds a quiz from your files: multiple choice, true or false, enumeration, matching, problem solving and more.',
      'Leave the difficulty on Adaptive and I\'ll pick it from how you\'ve been doing. Every wrong answer comes with an explanation, and it comes back another day. Sneaky, right?',
    ],
    steps: ['Open Practice › Quiz', 'Pick a subject (and a topic if you want)', 'Choose question types, difficulty and how many', 'Review the ones you missed at the end'],
    appId: 'practice',
  },
  {
    id: 'question-bank', group: 'Learn', title: 'How do I add my own questions?', keywords: ['add', 'own', 'question', 'bank', 'create', 'edit', 'write', 'custom', 'import', 'export'],
    say: ['Practice › Question bank lets you write your own questions, and change, star or remove the ones I made. They show up in quizzes and games too.', 'Want to share them? Settings › Data & backup saves your questions as a file, and a friend can add them there.'],
    appId: 'practice', props: { tab: 'bank' },
  },
  {
    id: 'cards', group: 'Learn', title: 'How do the flashcards work?', keywords: ['flashcard', 'flashcards', 'card', 'cards', 'deck', 'anki', 'repeat', 'spaced', 'repetition', 'memorize', 'memorise', 'flip', 'terms'],
    say: [
      'Practice › Flashcards has a card for every term, date and formula in your files. Turn it, then tell me honestly if you knew it. I can smell fibs.',
      'Cards you know come back later and later. Cards you forgot come back soon. That is how things stay in your head.',
    ],
    steps: ['Open Practice › Flashcards', 'Press Space to turn a card', 'Press 1 if you did not know it, 2 if you did'],
    appId: 'practice', props: { tab: 'cards' },
  },
  {
    id: 'review', group: 'Learn', title: 'What does “to repeat today” mean?', keywords: ['repeat', 'due', 'review', 'missed', 'today', 'plan', 'mistake', 'mistakes', 'wrong', 'again', 'spaced'],
    say: ['A question you miss comes back the next day. Get it right and it waits longer each time: 3 days, a week, two weeks, a month.', 'Today\'s plan on the board shows what is ready. A few minutes a day keeps everything fresh. Like fish. Mmm, fish.'],
    appId: 'practice',
  },
  {
    id: 'print', group: 'Learn', title: 'Can I print a reviewer?', keywords: ['print', 'paper', 'pdf', 'save', 'export', 'handout', 'printout', 'offline'],
    say: ['Yes! Open a subject or a lesson and press Print. You get the lessons, the questions and the answers at the end. Choose "Save as PDF" in the print window to keep it as a file.'],
    steps: ['Open Subjects, or a topic in Study', 'Press Print', 'Choose your printer, or "Save as PDF"'],
    appId: 'subjects',
  },
  {
    id: 'find', group: 'Learn', title: 'How do I find something quickly?', keywords: ['find', 'search', 'look', 'quick', 'where', 'shortcut', 'open', 'jump', 'go'],
    say: ['Press Ctrl + K anywhere, or the magnifying glass at the top of the board. Type a topic, a file, a note or a page of the app, and press Enter.', 'It searches the text inside your files as well. My nose for this is excellent.'],
  },
  {
    id: 'subjects', group: 'Learn', title: 'How do I manage subjects and topics?', keywords: ['subject', 'subjects', 'topic', 'subtopic', 'course', 'add', 'rename', 'reorder', 'delete', 'organize', 'exam', 'date', 'countdown', 'colour', 'color'],
    say: ['The Subjects page is where subjects, topics and subtopics live. You can add, rename, reorder or remove them.', 'Set the day of your exam there too, and I count down on the board. No panic. Just a tiny bit of healthy panic.'],
    appId: 'subjects',
  },
  {
    id: 'library', group: 'Learn', title: 'Where are my files and PDFs? (My Files)', keywords: ['pdf', 'pdfs', 'library', 'reference', 'references', 'file', 'files', 'document', 'module', 'folder', 'watched', 'page', 'original', 'remove', 'delete', 'rename', 'read', 'again'],
    say: [
      'Everything you add is in My Files. See what I made from each file, search inside all of them, look at any page, or read a file again.',
      'You can also give me a folder to watch. Put a new file in it and I make a reviewer from it by myself. I never change or delete anything there.',
    ],
    steps: ['Open My Files', 'Click a file to see its topics and pages', 'Search with the box at the top', 'Open “Watched folder” to choose a folder'],
    appId: 'library',
  },

  // ---------- Tools ----------
  {
    id: 'solvers', group: 'Tools', title: 'What are the Solvers?', keywords: ['solver', 'solvers', 'derivative', 'limit', 'ph', 'chemistry', 'calculus', 'statistics', 'mean', 'formula', 'formulas', 'math', 'step', 'compute'],
    say: ['Solvers work out problems step by step: derivatives, limits, pH, averages and plenty more. The formulas from your own files are there too: type what you know and I find the rest.', 'Great for checking your homework. Not for skipping it. I\'m watching. 👀'],
    appId: 'solvers',
  },
  {
    id: 'calculator', group: 'Tools', title: 'Where is the calculator?', keywords: ['calculator', 'calc', 'compute', 'convert', 'unit', 'units', 'scientific', 'math', 'arithmetic'],
    say: ['The Calculator is a scientific one with a unit converter. Powers and roots go in neat little boxes.', 'In the Quiz Arena there\'s a small calculator button at the top, and it opens at the side without covering the question.'],
    appId: 'calculator',
  },
  {
    id: 'timer', group: 'Tools', title: 'How does the study timer work?', keywords: ['timer', 'pomodoro', 'stopwatch', 'countdown', 'focus', 'time', 'break', 'clock', 'idle', 'tracking'],
    say: [
      'The Study Timer has a stopwatch, a countdown, Pomodoro and auto-tracking. It only counts while you\'re actually active, so no cheating by leaving the room. I would know.',
      'Study time is what unlocks the minigames, so every minute counts twice!',
    ],
    steps: ['Open Study Timer', 'Pick Pomodoro, countdown, stopwatch or auto', 'Press start and get studying', 'Change Pomodoro lengths in Settings › Study & games'],
    appId: 'timer',
  },
  {
    id: 'notes', group: 'Tools', title: 'Can I take notes?', keywords: ['notes', 'note', 'write', 'draw', 'pen', 'highlighter', 'jot', 'memo'],
    say: ['Notes are quick pages you can type on and draw on with a pen, a highlighter and an eraser. They save by themselves.', 'Tag a note with a subject so you can find it later. Future you says thanks.'],
    appId: 'notes',
  },
  {
    id: 'music', group: 'Tools', title: 'How do I play music?', keywords: ['music', 'spotify', 'song', 'songs', 'playlist', 'play', 'local', 'mp3', 'lyrics', 'audio', 'listen'],
    say: [
      'The Music page plays Spotify (sign in with your own account) or music files from your own device. Bring .lrc files and I\'ll show the lyrics too.',
      'I can start your study playlist when a study session begins. Set that up in Settings › Audio & music. Lo-fi beats to nap to... I mean, to study to.',
    ],
    appId: 'music',
  },
  {
    id: 'skins', group: 'Tools', title: 'What do the player skins do (cassette, LCD)?', keywords: ['skin', 'skins', 'cassette', 'tape', 'lcd', 'player', 'vinyl', 'record', 'look'],
    say: ['Player skins change how the music player looks: vinyl, a green LCD screen or a cassette tape whose reels spin while the song plays.', 'You buy them in the Cozy Store and pick one in Rewards. It shows on the Music page, the floating player and the Now playing widget.'],
    appId: 'store',
  },
  {
    id: 'phone', group: 'Tools', title: 'What is the phone for?', keywords: ['phone', 'smartphone', 'messages', 'mobile', 'retro'],
    say: ['The retro phone is a shortcut to your favourite apps, plus a Messages screen with everything I\'ve said lately. Yes, I text. I\'m a modern cat.'],
    appId: 'phone',
  },

  // ---------- Play ----------
  {
    id: 'unlock-games', group: 'Play', title: 'How do I unlock the minigames?', keywords: ['unlock', 'locked', 'lock', 'games', 'minigame', 'minigames', 'play', 'minutes', 'earn', 'why'],
    say: [
      'Minigames unlock after you study for a while today: Flashcard Memory after 15 minutes, Chess after 30 and the Rubik\'s Cube after 60.',
      'You can change those times in Settings › Study & games. But study first, play later! That\'s the deal. I drafted the contract myself.',
    ],
    appId: 'minigames',
  },
  {
    id: 'chess', group: 'Play', title: 'How do I play chess against Le Rigby?', keywords: ['chess', 'le', 'french', 'cousin', 'board', 'checkmate', 'king', 'beret', 'baguette'],
    say: [
      'Ah, mon cousin, Le Rigby! He has a beret, a moustache and a baguette, and he thinks he\'s better than me. He is not.',
      'Pick Croissant, Café au lait or Grand Maître, choose White or Black, and click a piece to see where it can go. Win once to earn the "Échec et Mat" achievement.',
    ],
    appId: 'chess',
  },
  {
    id: 'rubiks', group: 'Play', title: 'How do I turn the Rubik\'s Cube?', keywords: ['rubiks', 'rubik', 'cube', 'turn', 'rotate', 'arrow', 'puzzle', 'solve'],
    say: [
      'Drag around the cube to spin it any way you like. Then hover a square, and arrows pop up showing which way that row can turn. Click one to turn it.',
      'On a phone, tap a square first, then tap an arrow. Scramble it, then race your best time. I solved it once. Using my face. It did not help.',
    ],
    appId: 'rubiks',
  },
  {
    id: 'memory', group: 'Play', title: 'What is Flashcard Memory?', keywords: ['memory', 'flashcard', 'flashcards', 'match', 'pairs', 'cards'],
    say: ['Flashcard Memory is a matching game: find each term\'s partner, using questions from your own bank. It\'s a break that still sneaks in some studying. Hehe, my favourite trick.'],
    appId: 'memory',
  },
  {
    id: 'arena', group: 'Play', title: 'What is the Quiz Arena?', keywords: ['arena', 'quiz', 'show', 'elimination', 'solo', 'challenge', 'friends', 'multiplayer', 'compete', 'competitive', 'cpu', 'players'],
    say: [
      'The Quiz Arena has three modes: Quiz Show, Elimination and Solo Challenge. In the first two, friends take turns on this device, and the computer players are always labelled CPU.',
      'Solo Challenge is timed, and it counts toward your progress and rewards. There\'s a calculator button at the top if the numbers get spicy.',
    ],
    appId: 'competitive',
  },
  {
    id: 'rewards', group: 'Play', title: 'How do XP, coins and levels work?', keywords: ['xp', 'coins', 'level', 'levels', 'rewards', 'achievement', 'achievements', 'earn', 'points', 'inventory', 'equip'],
    say: [
      'Lessons, correct answers and daily streaks give you XP and coins. XP levels you up, and coins buy cosmetics.',
      'Achievements give bonus rewards. Rewards is where you see them and equip what you\'ve bought. Nothing for learning is ever locked behind coins. That would be mean.',
    ],
    appId: 'rewards',
  },
  {
    id: 'store', group: 'Play', title: 'What can I buy in the Cozy Store?', keywords: ['store', 'shop', 'buy', 'decor', 'decoration', 'room', 'toys', 'cat', 'stickers', 'theme', 'wallpaper', 'spend'],
    say: ['The Cozy Store sells room decorations, toys for the cat, themes, stickers, player skins and my outfits. Everything is bought with study coins.', 'Cat toys go on the floor strip where she plays. Please buy her a box. Boxes are important.'],
    appId: 'store',
  },
  {
    id: 'pet', group: 'Play', title: 'Who is the cat at the bottom of the screen?', keywords: ['pet', 'cat', 'kitty', 'floor', 'bottom', 'walking', 'sleep', 'toy'],
    say: ['That\'s the board cat! She walks along the bottom of the screen, naps in beds and boxes and bats at toys you buy.', 'Change her speed and size, or turn her off, in Settings › Pet. She is NOT my replacement. We\'ve discussed this.'],
    appId: 'settings', props: { tab: 'pet' },
  },
  {
    id: 'desk', group: 'Play', title: 'What is the Desk?', keywords: ['desk', 'pin', 'pins', 'pictures', 'photos', 'stickers', 'decorate', 'pinup'],
    say: ['The Desk is your little corner: pin up pictures and stickers and arrange the things on your desk. Make it cozy. Studying is easier somewhere you like.'],
    appId: 'desk',
  },

  // ---------- You ----------
  {
    id: 'progress', group: 'You', title: 'How do I see my progress?', keywords: ['progress', 'stats', 'statistics', 'mastery', 'accuracy', 'percent', 'percentage', 'weak', 'improve', 'how', 'doing', 'score', 'time'],
    say: [
      'Progress shows your study time, accuracy, independent solves, mastery and the topics that need some love.',
      'Mastery grows as you answer questions in a topic and finish its lessons. Recent answers count most, and hard ones count extra.',
    ],
    appId: 'progress',
  },
  {
    id: 'pinboard', group: 'You', title: 'What is the Progress Board?', keywords: ['progress', 'board', 'pinboard', 'corkboard', 'cork', 'cards', 'map', 'overview', 'topics', 'string'],
    say: ['The Progress Board pins a card for every topic on a corkboard, with string joining the topics of each subject. Click a card to see how you\'re doing there.', 'It\'s like a detective board, but the mystery is how much you know. Spoiler: it\'s more than yesterday.'],
    appId: 'pinboard',
  },
  {
    id: 'board', group: 'You', title: 'How do I rearrange the board and widgets?', keywords: ['board', 'arrange', 'widgets', 'widget', 'move', 'layout', 'customize', 'rearrange', 'hide', 'page', 'pages', 'rail', 'side'],
    say: [
      'Press Arrange at the top of the board to move, hide or bring back widgets on any page.',
      'Study pages have a side rail too. Press Edit there to bring widgets like the timer or notes right next to your lesson.',
    ],
    steps: ['On the board, press Arrange', 'Move, hide or add widgets', 'In a study page, press Edit in the side rail to bring widgets beside it'],
  },
  {
    id: 'streak', group: 'You', title: 'How do streaks and the daily goal work?', keywords: ['streak', 'daily', 'goal', 'days', 'row', 'consistent', 'minutes'],
    say: ['Study a bit every day to grow your streak. Each day of it gives a small bonus. Your daily goal is 60 minutes unless you change it in Settings › Study & games.', 'Consistency beats cramming. Cats nap every day, and look how great we turned out.'],
    appId: 'settings', props: { tab: 'study' },
  },
  {
    id: 'settings', group: 'You', title: 'How do I change the theme or look?', keywords: ['settings', 'theme', 'dark', 'light', 'appearance', 'colour', 'color', 'font', 'wallpaper', 'cursor', 'fullscreen', 'controller'],
    say: ['Settings has everything: Appearance, Screen & controller, Companion, Pet, Audio & music, Accessibility & keys, Study & games, Files, Profile and Data & backup.', 'Themes and wallpapers you buy show up under Appearance. Press F11 for full screen.'],
    appId: 'settings',
  },
  {
    id: 'accessibility', group: 'You', title: 'Are there accessibility options?', keywords: ['accessibility', 'a11y', 'contrast', 'colorblind', 'colourblind', 'motion', 'reduce', 'touch', 'focus', 'big', 'readable'],
    say: ['Yes! Settings › Accessibility & keys has high contrast, colourblind modes, reduced motion, touch mode and focus rings. Everyone deserves a comfy study space.'],
    appId: 'settings', props: { tab: 'a11y' },
  },
  {
    id: 'shortcuts', group: 'You', title: 'Which keyboard shortcuts are there?', keywords: ['keyboard', 'shortcut', 'shortcuts', 'key', 'keys', 'hotkey', 'ctrl', 'enter', 'press'],
    say: ['Ctrl + K finds anything, Ctrl + / asks me, and Escape goes back. In a quiz, press 1 to 6 for an answer and Enter to check it.', 'The whole list is in Settings › Accessibility & keys.'],
    appId: 'settings', props: { tab: 'a11y' },
  },
  {
    id: 'quit', group: 'You', title: 'How do I close the app?', keywords: ['quit', 'exit', 'close', 'desktop', 'leave', 'escape'],
    say: ['In the desktop app, press Escape on the board, or choose Quit to desktop in Settings. I ask first, and everything is saved before the window closes.', 'You could also just... stay. With me.'],
    appId: 'settings',
  },
  {
    id: 'backup', group: 'You', title: 'How do I back up my progress?', keywords: ['backup', 'back', 'save', 'restore', 'export', 'import', 'data', 'transfer', 'lose', 'device', 'move'],
    say: ['Settings › Data & backup makes one file with everything: subjects, lessons, questions, progress, notes, rewards and settings. Restore it here or on another device.', 'I also keep a copy every day by myself. Your Spotify sign-in is never in a backup. Safety first. Then snacks.'],
    appId: 'settings', props: { tab: 'data' },
  },
  {
    id: 'notifications', group: 'You', title: 'Where are my notifications?', keywords: ['notifications', 'notification', 'bell', 'alerts', 'messages', 'history', 'missed'],
    say: ['The Notification center keeps everything the app told you: rewards, achievements, finished files and reminders. Missed a toast? It\'s in there.'],
    appId: 'notifications',
  },
  {
    id: 'history', group: 'Rigby', title: 'What did Rigby say earlier?', keywords: ['history', 'log', 'said', 'earlier', 'missed', 'dialogue', 'previous', 'back'],
    say: ['Press Log on my speech bubble to see what I said recently. The Companion page has the full history. I say a lot of wise things, so it\'s worth reading.'],
    appId: 'companion',
  },
];

/** Quick picks shown before anything is typed. */
export const GUIDE_SUGGESTIONS = ['what-can-you-do', 'add-files', 'teach-me', 'review', 'unlock-games', 'joke'];

const STOP = new Set(['how', 'do', 'does', 'i', 'the', 'a', 'an', 'to', 'is', 'are', 'what', 'where', 'can', 'my', 'me', 'of', 'in', 'on', 'it', 'and', 'or', 'for', 'you', 'rigby', 'with', 'use', 'work', 'there']);

function words(s: string) {
  return tokenize(s).filter((w) => !STOP.has(w));
}

/** Best guide entries for a free-text query, most relevant first. */
export function searchGuide(query: string, limit = 6): GuideEntry[] {
  const q = words(query);
  if (!q.length) return [];
  const scored = GUIDE.map((e) => {
    const title = new Set(words(e.title));
    const keys = tokenize(e.keywords.join(' '));
    let score = 0;
    for (const w of q) {
      if (title.has(w)) score += 3;
      if (keys.includes(w)) score += 3;
      else if (w.length >= 3 && keys.some((k) => k.startsWith(w) || (k.length >= 4 && w.startsWith(k)))) score += 2;
      else if (w.length >= 4 && e.say.some((s) => s.toLowerCase().includes(w))) score += 1;
    }
    return { e, score };
  }).filter((x) => x.score > 0);
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((x) => x.e);
}

export const guideById = (id: string) => GUIDE.find((e) => e.id === id);
