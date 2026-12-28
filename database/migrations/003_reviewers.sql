-- Reviewers made from imported files: topics, lessons, questions and flashcards know which file (and which part of it)
-- they came from, so a file can be read again, moved or removed without losing the student's progress.

ALTER TABLE documents ADD COLUMN meta TEXT NOT NULL DEFAULT '{}';      -- JSON DocMeta: unit name, warnings, open questions, answer keys
ALTER TABLE topics ADD COLUMN source_document_id INTEGER REFERENCES documents(id) ON DELETE SET NULL;
ALTER TABLE topics ADD COLUMN source_key TEXT;                         -- recognises the topic when the file is read again
ALTER TABLE topics ADD COLUMN extras TEXT NOT NULL DEFAULT '{}';       -- JSON TopicExtras: formulas, problem makers, generated name
ALTER TABLE lessons ADD COLUMN source_document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE;
ALTER TABLE chunks ADD COLUMN topic_id INTEGER REFERENCES topics(id) ON DELETE SET NULL;
ALTER TABLE questions ADD COLUMN gen_key TEXT;                         -- stable id of a generated question
ALTER TABLE questions ADD COLUMN fact TEXT;                            -- questions about the same fact share this
ALTER TABLE questions ADD COLUMN flagged INTEGER NOT NULL DEFAULT 0;   -- starred by the student
ALTER TABLE questions ADD COLUMN edited INTEGER NOT NULL DEFAULT 0;    -- changed by the student: never overwritten
ALTER TABLE questions ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;    -- removed by the student: stays away when the file is read again
ALTER TABLE subjects ADD COLUMN exam_date TEXT;                        -- YYYY-MM-DD

CREATE INDEX IF NOT EXISTS idx_questions_document ON questions(source_document_id);
CREATE INDEX IF NOT EXISTS idx_topics_document ON topics(source_document_id);
CREATE INDEX IF NOT EXISTS idx_attempts_question ON attempts(question_id);

-- Flashcards: terms, dates, formulas and imported decks
CREATE TABLE IF NOT EXISTS cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  topic_id INTEGER REFERENCES topics(id) ON DELETE CASCADE,
  document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE,      -- NULL = written by the student
  kind TEXT NOT NULL DEFAULT 'term',                                   -- term | card | date | formula
  front TEXT NOT NULL,
  back TEXT NOT NULL,
  page INTEGER,
  gen_key TEXT,
  box INTEGER NOT NULL DEFAULT 0,                                      -- 0 = new, then one step per day it was remembered
  due TEXT,                                                            -- YYYY-MM-DD, NULL = not seen yet
  seen INTEGER NOT NULL DEFAULT 0,
  lapses INTEGER NOT NULL DEFAULT 0,
  last_seen TEXT,
  edited INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cards_topic ON cards(topic_id);
CREATE INDEX IF NOT EXISTS idx_cards_subject ON cards(subject_id, due);

-- When a question should come back: missed ones the next day, known ones later and later
CREATE TABLE IF NOT EXISTS reviews (
  question_id INTEGER PRIMARY KEY REFERENCES questions(id) ON DELETE CASCADE,
  box INTEGER NOT NULL DEFAULT 0,
  due TEXT NOT NULL,
  last_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reviews_due ON reviews(due);
