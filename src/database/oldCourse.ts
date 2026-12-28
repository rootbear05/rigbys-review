// The app used to come with a ready-made course. It now makes its reviewers from the student's own files, so the old
// course is taken out once. Everything the student added, earned or wrote stays: own topics and questions, files,
// notes, study time, XP, coins, achievements and results.
import { all, compact, run, scalar, tx } from './db';

const SUBJECTS = ['Diffcal', 'Chem', 'MMW', 'UTS', 'RPH'];
/** topics the old course created (needed only for those that had no lesson or questions of their own) */
const TOPICS = new Set(`
Review on Functions|Language of Functions and Relations|Types of Functions|Symmetry of Functions|Composite Functions|Limits and Continuity|Basic Limit Theorems
One-sided and Infinite Limits|Limits at Infinity|Limits of Trigonometric Functions|Continuity|Derivatives of Algebraic Functions|Slope, Tangent and Normal Lines
Increment Method|Differentiation Rules|Chain Rule|Higher Order Derivatives|Implicit Differentiation|The Differential|Rate of Change|Derivatives of Transcendental Functions
Trigonometric Functions|Inverse Trigonometric Functions|Hyperbolic Functions|Exponential and Logarithmic Functions|L'Hôpital's Rule|Acids and Bases|Acid–Base Definitions
Strength and Properties|pH and pOH|Dilution and pH|Weak Acid and Base Equilibria|Neutralization and Titration|Solid State Chemistry|Types of Solids|Cubic Unit Cells
Density of a Unit Cell|Introduction to Organic Chemistry|Hydrocarbons|Nomenclature|Isomers|Functional Groups|Nuclear Chemistry|Nuclear Reactions and Equations
Nuclear Stability and Binding Energy|Radioactive Decay and Half-life|Fission and Fusion|Applications and Biological Effects|Quiz Reviewer
Quiz 2 – Acids, Bases and Titration|Quiz 3 – Crystalline Solids and Unit Cells|Quiz 4 – Nuclear Chemistry|Quiz 5 – Hydrocarbons and Functional Groups
Module 4: Mathematical System|4.1 Modular Arithmetic|4.2 Operations on Modular Arithmetic|Module 5: Data Management|5.1 The Data|5.2 Measures of Central Tendency
5.3 Measures of Dispersion|The Material Self|The Spiritual Self|The Political Self|The Digital Self|Managing and Caring for the Self|Local History|Oral History
Philippine Historical Heritage|The Philippine Constitution|Historical Development of the Constitution|The Preamble|The 18 Articles of the 1987 Constitution
Important Constitutional Concepts
`.trim().split(/[|\n]/));

const yes = (sql: string, params: (string | number)[] = []) => scalar<number>(`SELECT EXISTS(${sql})`, params) === 1;

/** Is anything of the old course in this database? */
export const hasOldCourse = (): boolean =>
  yes("SELECT 1 FROM questions WHERE origin = 'builtin'") || yes("SELECT 1 FROM lessons WHERE origin = 'builtin'") || yes("SELECT 1 FROM documents WHERE path LIKE 'bundled/%'");

export function removeOldCourse(): { questions: number; lessons: number; topics: number; subjects: number; kept: string[] } {
  const report = tx(() => {
    const topics = all<{ id: number; name: string; old: number }>(
      `SELECT t.id, t.name, (EXISTS(SELECT 1 FROM lessons l WHERE l.topic_id = t.id AND l.origin = 'builtin') OR EXISTS(SELECT 1 FROM questions q WHERE q.topic_id = t.id AND q.origin = 'builtin')) AS old
       FROM topics t ORDER BY t.parent_id IS NULL, t.id`,
    ).filter((t) => t.old || TOPICS.has(t.name));
    const subjects = all<{ id: number; name: string }>(
      `SELECT s.id, s.name FROM subjects s WHERE s.name IN (${SUBJECTS.map(() => '?').join(',')}) OR EXISTS(SELECT 1 FROM questions q WHERE q.subject_id = s.id AND q.origin = 'builtin')
       OR EXISTS(SELECT 1 FROM documents d WHERE d.subject_id = s.id AND d.path LIKE 'bundled/%')`, SUBJECTS,
    );
    const questions = run("DELETE FROM questions WHERE origin = 'builtin'").changes;
    const lessons = run("DELETE FROM lessons WHERE origin = 'builtin'").changes;
    // own copies of the old modules were only marked as "the same file": they can become reviewers now
    run("UPDATE documents SET status = 'pending', error = NULL, duplicate_of = NULL, mtime = 0 WHERE duplicate_of IN (SELECT id FROM documents WHERE path LIKE 'bundled/%')");
    run("DELETE FROM documents WHERE path LIKE 'bundled/%'");

    // subtopics come first, so a main topic goes when nothing is left under it
    let gone = 0;
    for (const t of topics) {
      const used = yes('SELECT 1 FROM questions WHERE topic_id = ?', [t.id]) || yes('SELECT 1 FROM lessons WHERE topic_id = ?', [t.id]) || yes('SELECT 1 FROM cards WHERE topic_id = ?', [t.id])
        || yes('SELECT 1 FROM document_topics WHERE topic_id = ?', [t.id]) || yes('SELECT 1 FROM topics WHERE parent_id = ?', [t.id]);
      if (used) run('UPDATE topics SET generator = NULL WHERE id = ?', [t.id]);
      else { run('DELETE FROM topics WHERE id = ?', [t.id]); gone++; }
    }

    const kept: string[] = [];
    let dropped = 0;
    for (const s of subjects) {
      if (['topics', 'questions', 'cards', 'documents', 'notes'].some((t) => yes(`SELECT 1 FROM ${t} WHERE subject_id = ?`, [s.id]))) { kept.push(s.name); continue; }
      // study time keeps its name in the history
      run("UPDATE study_sessions SET label = ? WHERE subject_id = ? AND label = ''", [s.name, s.id]);
      run('DELETE FROM subjects WHERE id = ?', [s.id]);
      dropped++;
    }
    // results still count for the totals, but no longer point to something that is gone
    run('UPDATE attempts SET topic_id = NULL WHERE topic_id IS NOT NULL AND topic_id NOT IN (SELECT id FROM topics)');
    run('UPDATE attempts SET subject_id = NULL WHERE subject_id IS NOT NULL AND subject_id NOT IN (SELECT id FROM subjects)');
    run("DELETE FROM settings WHERE key IN ('content.version', 'content.libraryVersion', 'content.removedBundled', 'seed.topicsVersion')");
    return { questions, lessons, topics: gone, subjects: dropped, kept };
  });
  try { compact(); } catch { /* only saves space */ }
  return report;
}
