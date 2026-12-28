# Rigby’s Review

An offline-first study app in a cozy pixel style. **Add any study file and it becomes a reviewer**: lessons, practice questions, flashcards, solvable formulas and games, each citing the page it came from. No course material is built in and nothing is uploaded: everything is made on your own device, by rules. It includes a visual-novel study companion (Rigby), a pixel cat who lives along the bottom of the screen with her cat tree and toys, a cozy room you decorate with study coins, a corkboard of your progress, minigames you unlock with study time, and Spotify music for study sessions. It works with a mouse, touch, keyboard or a game controller.

Runs as a Windows desktop app (Tauri `.exe`), in the browser, and as a mobile app (Capacitor).

## Quick start

```powershell
npm install
npm run dev          # browser at http://127.0.0.1:5173
npm run tauri:dev    # desktop window with hot reload
npm run tauri:build  # Windows installer -> src-tauri/target/release/bundle/
npm test             # all tests
```

Android APK (needs Android Studio, which brings the SDK and Java):

```bash
npm run build && npx cap sync android
cd android && ./gradlew assembleDebug   # -> android/app/build/outputs/apk/debug/app-debug.apk
```

Set `JAVA_HOME` to Android Studio's `jbr` folder, and `android/local.properties` to `sdk.dir=C:/Users/<you>/AppData/Local/Android/Sdk`.

Ready-made builds are in `release/`: the Windows installer (`.exe` and `.msi`) and the Android APK. To install the APK, copy it to your phone and open it (allow "install unknown apps" for your file manager when asked). It's a debug build signed with a development key, fine for your own phone but not for the Play Store.

Requirements: Node 20+, and for the desktop build Rust (stable) plus WebView2 (bundled by the installer).

On a phone the layout changes: sections stack in one or two columns, apps open full screen, Rigby's speech becomes a strip you can close, the music player docks as a bar only while music is loaded, the cat's strip stays on the board, and the Android back button closes what's open. Spotify sign-in is desktop and web only; local music files work everywhere.

## First run

1. Press **Add files** in the top bar, or drop files or whole folders on the window. One file is enough for every part of the app.
2. Check the subject for each file (one subject for all, or one per file) and press **Make reviewers**.
3. Open **Study**, **Practice**, **Quiz Arena** or the minigames. They all use what was made from your files.

A scanned book takes a while (about 10 minutes for 400 pages, shown while it runs). The first chapters are ready after about a minute, and reading goes on where it stopped if you close the app.

To have files picked up by themselves, choose a **watched folder** in My Files or Settings, with one folder per subject. The files are only read, never changed or moved.

What can be read, how quizzes are matched with answer keys, and the limits: [docs/REFERENCE_GUIDE.md](docs/REFERENCE_GUIDE.md).

## What's inside

| App | What it does |
|---|---|
| Study | Teach Me (lessons made from your files, with read aloud, printing and "continue where you left off"), Answer My Question (answers from your files, with the page) and Let Me Solve It (hints and step checking, and the exercises printed in a textbook with the key formulas of their part) |
| Practice | Quizzes in 9 question types with adaptive difficulty, flashcards with spaced repetition, review of missed, due and starred questions, and a question bank you can edit, save as a file and share |
| Solvers | About 40 step-by-step solvers for calculus, chemistry, number theory and statistics, plus the formulas found in your own files. Subjects about quantum physics also get their own solvable problems in Practice and Let Me Solve It |
| Calculator | Scientific calculator (DEG/RAD, memory, history) and a unit converter. Powers and roots have their own keys (xʸ, x², √, ⁿ√, eˣ, 10ˣ) that insert a box you type the value into, so you never see ^ or sqrt |
| Progress Board | Every topic pinned on a corkboard, one lane per subject, joined by string. Click a card for mastery, accuracy, lessons, last studied, subtopics and Study/Practice buttons |
| Cozy Store and room | Spend study coins on room decorations and toys/furniture for your cat. Decorate the Cozy room widget by dragging, or put things "outside" on the floor strip where your cat climbs, naps and plays. The store also sells UI style (themes, widget frames, pixel cursors, screen effects such as sakura petals or snow, XP-bar skins and a title next to your level), pixel stickers you drag anywhere on screen (Delete peels one off), and Rigby cosmetics: skins (Pixel Rigby and recolours) plus a hat, face accessory, neckwear and a held tool, drawn on him in every expression. The Exclusives tab lists items you can only get by earning an achievement |
| Subjects | Create, edit and reorder subjects, topics and subtopics |
| My Files | Everything you added, what was made from it, search, the original file with its pages, read again, move, rename and remove |
| Progress | Study time, accuracy, mastery and weak topics, with charts and table views |
| Study Timer | Pomodoro, countdown and stopwatch. Counts only active time |
| Rewards | XP, coins, achievements and a cosmetic shop. Each reward pays once: a question the first time you answer it correctly, a lesson the first time you finish it, an achievement when it unlocks, and the perfect-quiz bonus once per topic per day. Pressing Done again is fine but earns nothing new. 26 achievements, most with an exclusive cosmetic |
| Pin-ups | The Pin up button in the top bar puts stickers and pictures on the page you're on, and they stay on that page. Drag to move, use the round handle or Q/E to rotate, −/+ to resize, F to change the frame, and Delete to peel one off. Pictures come from `materials/arts`, from Add your own art (kept on this device), Pixel Rigby portraits, original pixel scenes and pieces, and the Museum tab. 24 frame styles: polaroid, taped print, wooden, CRT TV (scanlines, glow, rolling bar), handheld console, film strip, retro window, postage stamp, pocket phone, easel, cassette, sticky note, sketchbook page, photo-booth strip, record sleeve (spinning record), pixel monitor, hanging scroll, lace doily, museum plaque, and the exclusives gilded, arcade, neon, holo trading card and heart locket |
| Pixel letters | The Letters tab in the Pin up tray spells words in magnet-style pixel letters (A–Z, 0–9, ! ? . : - + & ' ♥ ★) on the page you're on or the desk board, with no pushpin. Type a word to put it up in a row, or tap single letters. Ten colours or rainbow; select a letter and press F (or ◐) to change its colour |
| Museum art | The Museum tab in the Pin up tray searches the Art Institute of Chicago's public-domain collection (released under CC0) online. Only the words you type are sent. Saving downloads that one picture, keeps it on this device with its title and artist as the credit, and can turn it into pixel art (shrunk and reduced to a small palette on the device). Needs an internet connection |
| Desk | A desk widget on the Today page: a wall, a pin-up board for pictures and stickers, and things standing on the desk you can drag around. Opens full size to decorate. Walls (stripes, gingham, brick, wood, dots, sakura, pastel checks, night sky, clouds), boards (cork, pegboard, chalkboard, wire grid, whiteboard, patchwork quilt, felt), 28 desk things (teapot, fishbowl, bonsai, record player, piggy bank, game console, quill and ink, calculator, hourglass and more) and string lights come from the Cozy Store |
| Sound effects | Answers play right, close (a near miss such as a rounding or sign slip, or half the parts right) or wrong. Buying, equipping, achievements, lesson pages, hints, card flips, flags, timer start and stickers each have their own short synthesized sound |
| Minigames | Flashcard Memory (15 min), Chess vs Le Rigby (30 min) and a 3D pixel-art Rubik's Cube (60 min), each unlocked by study time. Games open on their own full page with tabs for every game; the boards scale up to fill it, and the Arcade hub shows each game as a pixel cabinet with a block progress bar while locked |
| Quiz Arena | Quiz Show and Elimination on a pixel-art game-show stage (pixel curtains and valance, dithered spotlights, a marquee sign with chasing bulbs, plank floor, and a podium for every contestant with an LCD score, a ✔/✘ lamp and a crown for the winner). The CPU Rigbys are redrawn as pixel sprites. CPU players are Mint, Berry, Sky, Grape and Lemon Rigby, recoloured Rigbys that talk back. Plus a Solo Challenge |
| Music | Spotify (PKCE sign-in, built-in player or Spotify Connect), your own local files, and lyrics from your `.lrc` files. The Now playing and Album widgets (album cover with a spinning record sliding out of its sleeve) sit on the Today page; on every other page a floating player with the cover and a spinning vinyl takes over. Covers come from Spotify or from the art embedded in your own MP3, FLAC and M4A files: drag it anywhere, change its size and opacity, show the seek bar and volume, or hide it (the ♪ Player button in the top bar brings it back) |
| Board | One page per section, switched with the floating dock (or LB/RB on a controller). Arrange mode reorders, hides, and moves widgets to another page or beside a study page ("Move to"); compact mode |
| Study pages | Study, Practice, Solvers, Progress Board, References, Subjects and Progress open as full pages: the app fills the page, a side rail shows Rigby large with his dialogue plus any widgets you brought there, and tabs jump between study pages. Other apps (store, rewards, games, settings...) open in a smaller focus panel. Esc or Board goes back |
| Screen & controller | Fullscreen toggle (also F11). Xbox/PlayStation/Switch Pro controllers: D-pad or stick to move, A select, B back, LB/RB tabs or sections, Start for settings |
| Companion talk | Rigby's lines belong to the page they were said on: leave a lesson and its narration stops. On the main board he tells random fun facts and silly jokes when he has been quiet for a while (Settings › Companion to turn off). Achievements and level-ups still follow you everywhere |
| Rigby as a guide | The first time you open each page, Rigby gives a short guided intro. After that he sometimes says hello, and when a page has been quiet for a while he drops a tip about it (never during quizzes or games). **Ask Rigby** (Ctrl + /, F1, or the ? on his speech bubble, the board corner, the study rail or his widget) searches a built-in handbook of every feature: he explains it in his own silly voice and offers Take me there. In lessons he marks key terms in yellow and underlines the important lines, leaves a study tip on every section, and What's important? has him read the key lines with you while they light up. Intros, tips and highlights can be turned off in Settings › Companion |
| Notes | Type and draw on the same page: pen (5 colours), highlighter, eraser, undo. Works in the Notes app and the Notes widget |
| Phone, Notifications, Companion, Settings | The in-game phone, notes, a notification center, companion expressions, sprites and history, and all preferences, including backup and restore. **Quit to desktop** in Settings, or Escape on the board and the start screen, saves and closes the app after asking |

## Privacy and safety

- Your files are read on this device and are never uploaded.
- Spotify uses Authorization Code with PKCE. There is no client secret, and your password never touches the app. Tokens are kept in the Windows Credential Manager on desktop and in local browser storage on web, and they are never included in backups.
- Lyrics come only from files you provide. Nothing is scraped.
- Math input is parsed by a locked-down math engine: `import`, `evaluate`, `parse` and similar functions are blocked, and code is never executed.
- All pixel art is original and drawn in code. I checked free CC0 packs (for example Kenney's Roguelike Indoor pack), but they are top-down tiles with no cat furniture, so nothing third-party is bundled.
- Backups are a single `.studyverse` file. **Settings → Data & backup** covers backup, restore, automatic backups, JSON export and questions as a file.

## Project layout

```
src/
  app/          App shell, app registry
  layouts/      Widget board shell (HUD, section pages, dock, study pages, focus panel), wallpaper
  components/   UI kit, pixel icons, pixel art, charts
  features/     One folder per app. importer/ reads files, reviewer/ makes lessons and questions from them
  database/     sql.js database, migrations, repositories, storage adapters
  services/     Math engine, sound and voice, rewards, events, platform bridge
  stores/       zustand stores (settings, timer, windows, companion)
src-tauri/      Rust desktop backend (files, atomic DB saves, keychain secrets, Spotify loopback)
android/        Capacitor Android project (generated; app icon, splash colour and back button set up)
release/        Built installers: Windows .exe/.msi and the Android .apk
materials/      Your files: references, character art, pictures, music
public/engines/ Offline engines for PDF pictures, scanned pages (OCR) and RAR/7z folders, with their licences
tests/          Vitest tests
docs/           Guides
```

More detail: [docs/REFERENCE_GUIDE.md](docs/REFERENCE_GUIDE.md), [docs/SPOTIFY_SETUP.md](docs/SPOTIFY_SETUP.md), [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md).
