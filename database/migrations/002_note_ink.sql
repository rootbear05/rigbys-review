-- Drawings on notes: JSON list of pen strokes drawn over the note text (see src/components/InkNote.tsx).
ALTER TABLE notes ADD COLUMN ink TEXT NOT NULL DEFAULT '';
