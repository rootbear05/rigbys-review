// Central app registry. To add an app: create a component and add an entry here.
import { lazy, type ComponentType, type LazyExoticComponent } from 'react';
import type { WindowState } from '@/types';
export interface AppMeta {
  id: string;
  title: string;
  /** preferred panel size when the app is opened from the widget board */
  defaultSize: { w: number; h: number };
  minSize?: { w: number; h: number };
}

/** `win` describes the panel the app is shown in; apps read `win.props` for launch options. */
export interface AppProps { win: WindowState }

export interface AppDef extends AppMeta {
  icon: string;
  description: string;
  component: LazyExoticComponent<ComponentType<AppProps>>;
  /** a main app (has its own widget or tile on the board) */
  launcher?: boolean;
  /** shown on the in-game phone */
  phone?: boolean;
  category: 'learn' | 'tools' | 'fun' | 'system';
}

const L = (f: () => Promise<{ default: ComponentType<AppProps> }>) => lazy(f);

export const APPS: AppDef[] = [
  { id: 'study', title: 'Study', icon: 'study', category: 'learn', launcher: true, description: 'Lessons, answers from your files, and problems to solve', defaultSize: { w: 980, h: 680 }, component: L(() => import('@/features/study/StudyApp')) },
  { id: 'practice', title: 'Practice', icon: 'practice', category: 'learn', launcher: true, description: 'Quizzes, flashcards and your question bank', defaultSize: { w: 900, h: 660 }, component: L(() => import('@/features/practice/PracticeApp')) },
  { id: 'subjects', title: 'Subjects', icon: 'subjects', category: 'learn', launcher: true, description: 'Subjects, topics and exam days', defaultSize: { w: 900, h: 600 }, component: L(() => import('@/features/subjects/SubjectsApp')) },
  { id: 'library', title: 'My Files', icon: 'library', category: 'learn', launcher: true, description: 'Your files, what was made from them, and a search through all of them', defaultSize: { w: 960, h: 640 }, component: L(() => import('@/features/reference_library/LibraryApp')) },
  { id: 'solvers', title: 'Solvers', icon: 'solvers', category: 'tools', launcher: true, description: 'Step-by-step solvers, with the formulas from your files', defaultSize: { w: 900, h: 660 }, component: L(() => import('@/features/solvers/SolversApp')) },
  { id: 'calculator', title: 'Calculator', icon: 'calculator', category: 'tools', launcher: true, phone: true, description: 'Scientific calculator and unit converter', defaultSize: { w: 380, h: 600 }, minSize: { w: 300, h: 460 }, component: L(() => import('@/features/calculator/CalculatorApp')) },
  { id: 'progress', title: 'Progress', icon: 'progress', category: 'learn', launcher: true, phone: true, description: 'Study time, accuracy, mastery and growth', defaultSize: { w: 940, h: 660 }, component: L(() => import('@/features/progress/ProgressApp')) },
  { id: 'pinboard', title: 'Progress Board', icon: 'board', category: 'learn', launcher: true, phone: true, description: 'Every topic pinned on a corkboard, joined by subject', defaultSize: { w: 1100, h: 700 }, component: L(() => import('@/features/pinboard/PinboardApp')) },
  { id: 'desk', title: 'Desk', icon: 'notes', category: 'fun', launcher: true, phone: true, description: 'Your desk and pin-up board: pictures, stickers and little things', defaultSize: { w: 1000, h: 660 }, component: L(() => import('@/features/pins/DeskApp')) },
  { id: 'store', title: 'Cozy Store', icon: 'store', category: 'fun', launcher: true, phone: true, description: 'Room decorations and cat toys, bought with study coins', defaultSize: { w: 900, h: 660 }, component: L(() => import('@/features/room/StoreApp')) },
  { id: 'timer', title: 'Study Timer', icon: 'timer', category: 'tools', launcher: true, phone: true, description: 'Stopwatch, countdown and pomodoro with active-time tracking', defaultSize: { w: 420, h: 560 }, component: L(() => import('@/features/timer/TimerApp')) },
  { id: 'rewards', title: 'Rewards', icon: 'rewards', category: 'fun', launcher: true, description: 'XP, achievements and the cosmetic shop', defaultSize: { w: 900, h: 640 }, component: L(() => import('@/features/rewards/RewardsApp')) },
  { id: 'minigames', title: 'Minigames', icon: 'minigames', category: 'fun', launcher: true, phone: true, description: 'Study-break games unlocked by study time', defaultSize: { w: 720, h: 520 }, component: L(() => import('@/features/minigames/MinigamesApp')) },
  { id: 'competitive', title: 'Quiz Arena', icon: 'competitive', category: 'fun', launcher: true, description: 'Quiz Show, Elimination and Solo Challenge', defaultSize: { w: 900, h: 660 }, component: L(() => import('@/features/competitive/CompetitiveApp')) },
  { id: 'phone', title: 'Phone', icon: 'phone', category: 'tools', launcher: true, description: 'Your retro phone', defaultSize: { w: 300, h: 560 }, minSize: { w: 280, h: 500 }, component: L(() => import('@/features/smartphone/PhoneApp')) },
  { id: 'music', title: 'Music', icon: 'music', category: 'tools', launcher: true, phone: true, description: 'Spotify player with album art', defaultSize: { w: 380, h: 520 }, minSize: { w: 300, h: 300 }, component: L(() => import('@/features/spotify/MusicApp')) },
  { id: 'notes', title: 'Notes', icon: 'notes', category: 'tools', phone: true, description: 'Quick notes', defaultSize: { w: 560, h: 460 }, component: L(() => import('@/features/smartphone/NotesApp')) },
  { id: 'settings', title: 'Settings', icon: 'settings', category: 'system', launcher: true, phone: true, description: 'Appearance, dialogue, audio, accessibility, data', defaultSize: { w: 820, h: 620 }, component: L(() => import('@/features/settings/SettingsApp')) },
  { id: 'companion', title: 'Companion', icon: 'cat', category: 'fun', phone: true, description: 'About your study companion', defaultSize: { w: 560, h: 560 }, component: L(() => import('@/features/companion/CompanionApp')) },
  { id: 'notifications', title: 'Notifications', icon: 'bell', category: 'system', phone: true, description: 'Notification center', defaultSize: { w: 420, h: 520 }, component: L(() => import('@/features/notifications/NotificationsApp')) },
  { id: 'memory', title: 'Flashcard Memory', icon: 'star', category: 'fun', description: 'Minigame', defaultSize: { w: 680, h: 600 }, component: L(() => import('@/features/minigames/MemoryMatch')) },
  { id: 'chess', title: 'Chess vs Le Rigby', icon: 'chess', category: 'fun', description: 'Minigame', defaultSize: { w: 900, h: 640 }, component: L(() => import('@/features/minigames/chess/ChessApp')) },
  { id: 'rubiks', title: "Rubik's Cube", icon: 'cube', category: 'fun', launcher: true, phone: true, description: '3D Rubik\'s Cube', defaultSize: { w: 760, h: 640 }, component: L(() => import('@/features/minigames/rubiks/RubiksApp')) },
];

export const appById = (id: string) => APPS.find((a) => a.id === id);
