/** The parts of Settings, in order. `about` is what someone might look for. */
export const SETTINGS_TABS = [
  { id: 'appearance', label: 'Appearance', icon: 'sparkle', about: 'Theme, wallpaper, widgets, cursor' },
  { id: 'screen', label: 'Screen & controller', icon: 'screen', about: 'Full screen, text size, gamepad' },
  { id: 'companion', label: 'Companion', icon: 'cat', about: 'Rigby’s name, voice, jokes and tips' },
  { id: 'pet', label: 'Pet', icon: 'heart', about: 'The cat on the board' },
  { id: 'audio', label: 'Audio & music', icon: 'music', about: 'Volume, sounds, Spotify, floating player' },
  { id: 'a11y', label: 'Accessibility & keys', icon: 'star', about: 'Contrast, motion, colour vision, keyboard shortcuts' },
  { id: 'study', label: 'Study & games', icon: 'timer', about: 'Daily goal, pomodoro, unlocking games' },
  { id: 'files', label: 'Files', icon: 'library', about: 'Reading text in pictures, watched folder' },
  { id: 'profile', label: 'Profile', icon: 'progress', about: 'Your name' },
  { id: 'data', label: 'Data & backup', icon: 'folder', about: 'Backup, restore, export, questions as a file' },
] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number]['id'];
