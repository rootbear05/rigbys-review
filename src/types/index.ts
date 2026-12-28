// Core domain types for Rigby’s Review.
import type { Formula } from '@/features/reviewer/formulas';
import type { KeySet, OpenSet } from '@/features/reviewer/quiz';

export type Difficulty = 'easy' | 'medium' | 'hard';
export const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard'];

export type SolverKit = 'diffcal' | 'chem' | 'mmw' | 'concepts' | 'none';

export interface Subject {
  id: number;
  name: string;
  folder_name: string;
  description: string;
  color: string;
  icon: string;
  solver_kit: SolverKit;
  sort_order: number;
  created_at: string;
  /** YYYY-MM-DD */
  exam_date: string | null;
}

export interface TopicExtras {
  /** formulas of the file that numbers can be put into */
  formulas?: Formula[];
  /** built-in problem makers that fit the topic */
  generators?: string[];
  /** the name and description as they were made, to notice when the student changed them */
  auto?: { name: string; description: string; /** source_key of the topic it stood under (null = a main topic) */ parent?: string | null };
}

export interface Topic {
  id: number;
  subject_id: number;
  parent_id: number | null;
  name: string;
  description: string;
  objectives: string[];
  keywords: string[];
  generator: string | null;
  sort_order: number;
  created_at: string;
  /** the file this topic was made from (null: made by the student) */
  source_document_id: number | null;
  source_key: string | null;
  extras: TopicExtras;
}

export interface Citation {
  documentId: number;
  documentName: string;
  page?: number | null;
  section?: string | null;
  /** what the file calls its pages: 'page' (default), 'slide', 'sheet', 'chapter' … */
  unit?: string;
}

export type LessonItemKind =
  | 'text' | 'definition' | 'formula' | 'example' | 'steps' | 'summary' | 'note' | 'figure' | 'list' | 'table' | 'code' | 'heading';

export interface LessonItem {
  kind: LessonItemKind;
  title?: string;
  text: string;
  /** numbered steps, or the points of a list (a deeper point starts with one tab per level) */
  steps?: string[];
  /** table items */
  rows?: string[][];
  /** the first row of the table names its columns */
  head?: boolean;
  /** figure items: "doc:<document id>#page:12" or "doc:<document id>#zip:word/media/image1.png" (text is the caption) */
  src?: string;
  /** shown only after a click: answers, or the full text behind a summary */
  more?: string;
  /** 'open': questions of the file that wait for an answer key · 'task': a problem of a textbook · 'notes': its footnotes */
  tag?: 'open' | 'task' | 'notes';
  /** a line above `more` (where the answers come from), or the number of a formula ("2.16") */
  note?: string;
  citation?: Citation;
  /** true when the content is NOT from the student's own files */
  supplementary?: boolean;
}

export interface LessonSection {
  id: string;
  title: string;
  items: LessonItem[];
}

export interface Lesson {
  id: number;
  topic_id: number;
  title: string;
  sections: LessonSection[];
  origin: 'builtin' | 'user' | 'reference';
  sort_order: number;
  created_at: string;
  source_document_id?: number | null;
}

export type DocStatus = 'pending' | 'indexed' | 'error' | 'unsupported' | 'duplicate';

export interface DocumentRow {
  id: number;
  subject_id: number | null;
  path: string;
  name: string;
  ext: string;
  size: number;
  mtime: number;
  hash: string;
  status: DocStatus;
  error: string | null;
  duplicate_of: number | null;
  page_count: number;
  char_count: number;
  title: string | null;
  imported_at: string;
  indexed_at: string | null;
  /** JSON DocMeta */
  meta: string;
}

export interface DocMeta {
  /** what the file calls its pages; empty when it has only one part */
  unit?: string;
  /** what kind of file it is, in words ("PowerPoint slides") */
  label?: string;
  warnings?: string[];
  /** where the copy of the original is kept (see services/originals) */
  original?: string;
  /** numbered questions without an answer, with the topic they stand in */
  open?: (OpenSet & { topic: string })[];
  /** answers that belong to questions in another file */
  keys?: KeySet[];
  /** the name of the archive or email the file came in */
  from?: string;
  /** which version of the file readers made this (see READER) */
  reader?: number;
  /** a long scan that is not read to its end yet: so many of its scanned pages are in the reviewer. stopped: by the student or by an error */
  reading?: { done: number; total: number; stopped?: boolean };
}

export interface Chunk {
  id: number;
  document_id: number;
  ord: number;
  page: number | null;
  section: string | null;
  text: string;
  topic_id: number | null;
}

export interface CardRow {
  id: number;
  subject_id: number;
  topic_id: number | null;
  document_id: number | null;
  kind: 'term' | 'card' | 'date' | 'formula';
  front: string;
  back: string;
  page: number | null;
  gen_key: string | null;
  box: number;
  due: string | null;
  seen: number;
  lapses: number;
  last_seen: string | null;
  edited: number;
  hidden: number;
  created_at: string;
}

// ---------- Questions ----------
export type QuestionType =
  | 'multiple_choice'
  | 'true_false'
  | 'modified_true_false'
  | 'enumeration'
  | 'identification'
  | 'matching'
  | 'fill_blank'
  | 'short_answer'
  | 'problem_solving';

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  multiple_choice: 'Multiple Choice',
  true_false: 'True or False',
  modified_true_false: 'Modified True or False',
  enumeration: 'Enumeration',
  identification: 'Identification',
  matching: 'Matching Type',
  fill_blank: 'Fill in the Blanks',
  short_answer: 'Short Answer',
  problem_solving: 'Problem Solving',
};

export interface MCData { choices: string[]; answer: number }
export interface TFData { answer: boolean }
/** If false, `correction` is the word/phrase that makes the statement true; `underlined` is the word to judge. */
export interface MTFData { answer: boolean; underlined: string; correction?: string; /** other names that are also right */ accept?: string[]; exact?: boolean }
export interface EnumerationData { answers: string[]; ordered?: boolean; minRequired?: number }
/** `exact`: another term of the lesson is only a letter or two away, so typos are not forgiven */
export interface IdentificationData { answer: string; accept?: string[]; exact?: boolean }
export interface MatchingData { left: string[]; right: string[]; pairs: number[] } // pairs[i] = index in right for left[i]
export interface FillBlankData { blanks: string[][]; exact?: boolean } // each blank: list of accepted answers; prompt uses ___ markers
export interface ShortAnswerData { keywords: string[]; minKeywords?: number; model: string }
export interface ProblemData {
  answerKind: 'number' | 'expression' | 'text' | 'coefficients';
  answer: string;            // canonical answer (number as string, expression, text, or "2,1,2")
  tolerance?: number;        // relative tolerance for numbers (default 1e-3)
  unit?: string;
  variable?: string;         // for expression answers
  steps?: SolveStep[];       // for "Let me solve it" step entry
  hints?: Hint[];
  choices?: string[];        // the possible answers of a text problem, for a multiple-choice version
  wrong?: number[];          // what comes out of the usual mistakes, for a multiple-choice version
  method?: string;           // the built-in problem maker it comes from
}

export interface SolveStep {
  prompt: string;            // what to compute at this step
  answerKind: 'number' | 'expression' | 'text';
  answer: string;
  variable?: string;
  explanation: string;
  tolerance?: number;        // relative, for numbers (default 2e-3)
}

export type HintLevel = 'small' | 'concept' | 'formula' | 'step' | 'full';
export interface Hint { level: HintLevel; text: string }

export type QuestionData =
  | MCData | TFData | MTFData | EnumerationData | IdentificationData
  | MatchingData | FillBlankData | ShortAnswerData | ProblemData;

export type QuestionOrigin = 'builtin' | 'user' | 'reference' | 'generated';

export interface Question {
  id: number;                 // negative for generated (not stored) questions
  subject_id: number;
  topic_id: number | null;
  type: QuestionType;
  difficulty: Difficulty;
  prompt: string;
  data: any;
  explanation: string;
  solution: string[];
  formula: string;
  common_mistakes: string;
  objective: string;
  source_document_id: number | null;
  source_page: number | null;
  source_label: string | null;
  origin: QuestionOrigin;
  created_at: string;
  /** stable id of a question made from a file */
  gen_key?: string | null;
  /** questions about the same fact share this, so one quiz does not ask it twice */
  fact?: string | null;
  flagged?: number;
  edited?: number;
  hidden?: number;
}

export interface EvalResult {
  correct: boolean;
  score: number;              // 0..1
  feedback: string;
  expected: string;           // human-readable correct answer
  details?: string[];         // per-part feedback
  selfGrade?: boolean;        // short answer may need self-confirmation
  /** wrong, but nearly right (plays the 'so close' sound) */
  close?: boolean;
}

// ---------- Windows ----------
export interface WindowState {
  id: string;
  appId: string;
  title: string;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  minimized: boolean;
  maximized: boolean;
  props?: Record<string, unknown>;
}

// ---------- Companion ----------
export type Expression =
  | 'neutral' | 'happy' | 'excited' | 'thinking' | 'confused' | 'surprised'
  | 'disappointed' | 'encouraging' | 'celebrating' | 'studying' | 'evil';

export const EXPRESSIONS: Expression[] = [
  'neutral', 'happy', 'excited', 'thinking', 'confused', 'surprised',
  'disappointed', 'encouraging', 'celebrating', 'studying', 'evil',
];

export interface DialogueLine {
  expression: Expression;
  text: string;
}

// ---------- Solvers ----------
export interface SolverStep {
  title: string;
  detail: string;
  math?: string;
}

export interface SolverResult {
  ok: boolean;
  error?: string;
  given: { label: string; value: string }[];
  unknown: string;
  formula: string;
  substitution?: string;
  steps: SolverStep[];
  answer: string;
  explanation?: string;
}
