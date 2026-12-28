# Development status

Last updated: 2026-12-29

## What changed on 2026-12-29

- Scanned books: PDF pages stored as fax, JBIG2 or JPEG 2000 pictures were drawn white because the decoders of PDF.js were not part of the app. They are now in `public/engines/pdf`. A file without readable text is reported, never announced as ready. Reviewers that came out empty for this reason are read again by themselves.
- Reading runs in the background, page by page, in parts, and continues after a restart. Read pages are kept, so a new version of the app does not have to read them again.
- Textbooks: chapters from the contents pages, terms from bold print and index, formulas and figures as pictures of the page (`utils/cuts.ts`), exercises marked as tasks.
- Text that stood under headings such as "Contents" or "References", or on the first page, is no longer lost.
- When a file is read again, stars, review dates and removed questions stay, also when a topic got another name or place.
- Statements that begin like an order ("Set theory is …", "Stop codons end …") are used; several hundred more verbs are known.
- Checking answers (`utils/words.ts`): small typing slips are forgiven, but no longer words that mean something else (hydrophilic / hydrophobic, dependent / independent, DNA / RNA polymerase). "Nuclei" counts for "nucleus".
- Solvable problems for quantum physics (`features/solvers/quantum.ts`).
- A quiz without answers and an answer key are named as such after importing, and a quiz whose answers came with another file counts as a reviewer.
- Quit to desktop, with a question first.

## What changed on 2026-12-28

- The built-in course lessons, questions and figures are gone. The app now makes reviewers from any file the student adds (`src/features/importer`, `src/features/reviewer`).
- People who update from an older version can remove the old course content in one step. Progress, coins and items stay.
- Database schema 3 (`003_reviewers.sql`): flashcards, reviews, stars, exam days, and links from topics and questions to their file.
- The last version with built-in content is in `backups/before-any-file-import-2026-12-28.zip`.

## How it works

1. `importer/gather.ts` collects files; `detect.ts` recognises the type from the content.
2. `importer/readers/*` turn each file into the same simple structure (headings, paragraphs, lists, tables, pictures). `ocr.ts`, `scanner.ts` and `scan.ts` read scanned pages; `importer/book.ts` finds chapters and index of a book; `importStore.ts` is the queue.
3. `reviewer/build.ts` makes topics, lessons, facts, formulas, questions and flashcards. It is rule-based, runs in a worker and needs no internet.
4. `reviewer/save.ts` stores the result. Reading a file again keeps progress, stars and edits. Quizzes are matched with answer keys in the same subject.

## Checks

- `npm run typecheck` and `npm test` (tests for importing, making reviewers, practice, solvers, search, timer, backups and themes).
- The readers were also run on Word, PowerPoint, Excel, browser and phone files, on thousands of randomly damaged files, and on documents of about 1,000 pages.
- The web version was driven in Edge at desktop and phone sizes, in every theme.
- The Windows program itself was run as a separate copy (own identifier, copied data): it read the first 70 pages of a scanned book, also while minimised and after being closed in the middle (the other 339 pages came from a complete run in Edge), played the Quiz Show with it, and closed through "Quit to desktop".

## Known limits

- Not read: audio, video, handwriting, password-protected files, copy-protected e-books, OneNote, most Pages and Keynote files.
- PDF formulas drawn as pictures or spread over several lines (piecewise functions, stacked roots) can come out incomplete. In scanned books they are shown as pictures instead.
- Some symbols in scanned books are read as another letter, and a few names of topics keep a printing error of the book.
- Text recognition for scans is in English only.
- Saving a file from inside the Android app does nothing yet (`downloadBytes` in the WebView). Spotify sign-in is not available there.
- The watched folder and "show in folder" have not been tried in the installed desktop app.
- The Spotify player on the desktop depends on WebView2 supporting protected audio; otherwise the app controls another Spotify device.
