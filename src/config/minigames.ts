// Minigame registry. To add a game: add an entry here and a component in src/features/minigames.

export interface MinigameDef {
  id: string;
  name: string;
  description: string;
  /** default study minutes (today) needed to unlock; configurable in Settings */
  defaultUnlockMinutes: number;
  appId: string;
}

export const MINIGAMES: MinigameDef[] = [
  {
    id: 'memory',
    name: 'Flashcard Memory',
    description: 'Find the pairs: every term and its meaning come from your own files. A short break.',
    defaultUnlockMinutes: 15,
    appId: 'memory',
  },
  {
    id: 'chess',
    name: 'Chess vs Le Rigby',
    description: 'Play chess against Le Rigby, Rigby’s French cousin. Three levels, from Croissant to Grand Maître.',
    defaultUnlockMinutes: 30,
    appId: 'chess',
  },
  {
    id: 'rubiks',
    name: "Rubik's Cube",
    description: 'A 3D pixel cube: hover a square and pick an arrow to turn its row. Timer and personal bests.',
    defaultUnlockMinutes: 60,
    appId: 'rubiks',
  },
];
