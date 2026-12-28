// Problems with new numbers for a topic: from the built-in methods that fit it, and from the formulas in its file.
import type { Difficulty, ProblemData, Question, Topic } from '@/types';
import { formulaProblem, type Formula } from '@/features/reviewer/formulas';
import { buildHints, generateQuestion, hasGenerator, METHOD_NAMES, nextProblemId } from './generators';

export interface ProblemMaker {
  topic: Topic;
  kind: 'method' | 'formula';
  /** the generator, or the text of the formula */
  id: string;
  name: string;
  make: (difficulty: Difficulty, seed?: number) => Question | null;
}

/** The one shown in Subjects comes first. Choosing "none" or another one there counts for the whole topic. */
export function topicMethods(t: Topic): string[] {
  const auto = t.extras.generators ?? [];
  if (!t.generator) return [];
  return [...new Set(auto[0] === t.generator ? auto : [t.generator])].filter(hasGenerator);
}

const works = new Map<string, boolean>();
/** some formulas cannot be turned into a sensible problem ("sin θ = cos θ") */
function canPractise(f: Formula): boolean {
  let ok = works.get(f.text);
  if (ok === undefined) { try { ok = !!formulaProblem(f, 7, 'easy'); } catch { ok = false; } works.set(f.text, ok); }
  return ok;
}
export const topicFormulas = (t: Topic): Formula[] => (t.extras.formulas ?? []).filter(canPractise);

function fromFormula(f: Formula, t: Topic, difficulty: Difficulty, seed = Math.floor(Math.random() * 2 ** 31)): Question | null {
  const p = formulaProblem(f, seed, difficulty);
  if (!p) return null;
  const data: ProblemData = {
    answerKind: 'number', answer: String(p.answer), tolerance: 0.01, unit: p.unit || undefined, steps: p.steps,
    hints: buildHints({ steps: p.steps, concept: `You are looking for ${p.solver.unknown}. Write down what is given, then find the letter that is missing.`, formula: p.formula, explanation: p.explanation, solver: p.solver }),
  };
  return {
    id: nextProblemId(seed), subject_id: t.subject_id, topic_id: t.id, type: 'problem_solving', difficulty, prompt: p.prompt, data,
    explanation: p.explanation, solution: p.solver.steps.map((s) => `${s.title}: ${[s.detail, s.math].filter(Boolean).join('\n')}`), formula: p.formula,
    common_mistakes: '', objective: '', source_document_id: t.source_document_id, source_page: null, source_label: null, origin: 'generated', created_at: new Date().toISOString(),
  };
}

export function problemMakers(topics: Topic[]): ProblemMaker[] {
  const seen = new Set<string>();
  const once = (m: ProblemMaker) => !seen.has(m.id) && !!seen.add(m.id);
  return topics.flatMap((t): ProblemMaker[] => [
    ...topicMethods(t).map((id): ProblemMaker => ({ topic: t, kind: 'method', id, name: METHOD_NAMES[id] ?? id, make: (difficulty, seed) => generateQuestion(id, { subjectId: t.subject_id, topicId: t.id, difficulty, seed }) })),
    ...topicFormulas(t).map((f): ProblemMaker => ({ topic: t, kind: 'formula', id: f.text, name: f.name && f.name !== f.text ? f.name : f.text, make: (difficulty, seed) => fromFormula(f, t, difficulty, seed) })),
  ]).filter(once);
}

/** Tries a few makers, so one that has no answer for the chosen level does not end the search. */
export function anyProblem(makers: ProblemMaker[], difficulty: Difficulty, not?: string): Question | null {
  for (let i = 0; i < 12 && makers.length; i++) {
    const q = makers[Math.floor(Math.random() * makers.length)].make(difficulty);
    if (q && q.prompt !== not) return q;
  }
  return null;
}
