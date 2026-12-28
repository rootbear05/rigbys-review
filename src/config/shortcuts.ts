/** Every keyboard shortcut, for the list in Settings. A key name is one word; "+", "or" and "to" are read as words. */
export const SHORTCUTS: { where: string; keys: [string, string][] }[] = [
  { where: 'Everywhere', keys: [
    ['Ctrl + K', 'Find a topic, a file, a note or any page of the app'],
    ['Ctrl + /', 'Ask Rigby how something works'],
    ['Escape', 'Close what is open, or go back to the board. On the board of the desktop app: quit, after asking'],
    ['F11', 'Full screen on or off'],
  ] },
  { where: 'In a lesson', keys: [['← or →', 'The section before or after this one']] },
  { where: 'In a quiz', keys: [
    ['1 to 6', 'Choose an answer; A to F work too'],
    ['T or F', 'True or false'],
    ['Enter', 'Check the answer, then go on'],
    ['H', 'Show a hint'],
  ] },
  { where: 'With flashcards', keys: [
    ['Space', 'Turn the card'],
    ['1 or ←', 'I did not know it'],
    ['2 or →', 'I knew it'],
  ] },
  { where: 'Looking at a page', keys: [['← or →', 'The page before or after this one']] },
];
