# Database schemas

Rigby's Review stores everything in one SQLite database (`studyverse.db`).

- **Migrations** live in `../migrations/NNN_name.sql` and run in order on startup. The applied version is stored in SQLite's `PRAGMA user_version`. Never edit a migration that has shipped: add a new one.
- The runtime loads migrations through `src/database/migrations.ts` (imported as raw text by Vite), so adding a file there is the only step.
- Where the file lives:
  - Desktop (.exe): `%APPDATA%\com.studyverse.app\studyverse.db` (written atomically: temp file + rename, plus a rolling `studyverse.db.bak`).
  - Browser / mobile: IndexedDB database `studyverse`, key `db`.

## Tables (v3)

| Table | Purpose |
|---|---|
| settings | key → JSON value (theme, dialogue speed, folders, ...) |
| profile | single row: name, xp, coins |
| subjects, topics, lessons | subject → topic → subtopic (topics.parent_id) → lesson |
| documents, document_topics, chunks | My Files: files (`meta` holds unit names, waiting questions and answer keys), topic links, passages with page and section |
| questions | question bank (all types) with source document and page; `gen_key` recognises a question when its file is read again, `flagged` = starred, `edited`, `hidden` |
| cards, reviews | flashcards made from files, and when each card or question is due again |
| practice_sessions, attempts | every answer, with hints used, independence and response time |
| topic_progress | rolling mastery per topic |
| study_sessions | timer sessions with active vs idle seconds |
| reward_log | every XP/coin grant (used for anti-farming limits) |
| achievements, inventory | unlocked achievements and owned cosmetic items |
| minigame_records | personal bests |
| notes, notifications, companion_log | phone notes, notification center, dialogue history |
