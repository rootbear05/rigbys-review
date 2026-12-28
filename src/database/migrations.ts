// Ordered list of SQL migrations. Add new files to database/migrations and list them here.
import m001 from '../../database/migrations/001_initial.sql?raw';
import m002 from '../../database/migrations/002_note_ink.sql?raw';
import m003 from '../../database/migrations/003_reviewers.sql?raw';

export const MIGRATIONS: { version: number; name: string; sql: string }[] = [
  { version: 1, name: '001_initial', sql: m001 },
  { version: 2, name: '002_note_ink', sql: m002 },
  { version: 3, name: '003_reviewers', sql: m003 },
];

export const LATEST_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;
