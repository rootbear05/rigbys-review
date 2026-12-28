// Create / edit a question of any type.
import { useState } from 'react';
import type { Difficulty, Question, QuestionType } from '@/types';
import { QUESTION_TYPE_LABELS } from '@/types';
import { insertQuestion, updateQuestion, type NewQuestion } from '@/database/repos/questions';
import { listTopics } from '@/database/repos/subjects';
import { Field, Group, toast } from '@/components/ui';
import { useDbQuery } from '@/hooks/useDb';
import { QuestionView } from './QuestionView';
import { CutBox, each } from '@/utils/cuts';
import { say } from '@/components/Say';

/** What the numbers in an input box stand for. */
export function CutKey({ box }: { box: CutBox }) {
  if (!box.size) return null;
  return <div className="hint-bubble small">These numbers stand for printed symbols of your file. Move them where you like, or delete them: <span className="row wrap cut-key">{box.list.map((m, i) => <span key={i}><strong>⟦{i + 1}⟧</strong> {say(m)}</span>)}</span></div>;
}

/** Several answers in one line, with commas between them. The text stays as it is typed; only the list is tidy. */
function ListInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState(value.join(', '));
  return <input className="input" value={text} onChange={(e) => { setText(e.target.value); onChange(e.target.value.split(',').map((x) => x.trim()).filter(Boolean)); }} />;
}

const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);

function defaultData(t: QuestionType): any {
  switch (t) {
    case 'multiple_choice': return { choices: ['', '', '', ''], answer: 0 };
    case 'true_false': return { answer: true };
    case 'modified_true_false': return { answer: false, underlined: '', correction: '' };
    case 'enumeration': return { answers: [''], ordered: false };
    case 'identification': return { answer: '', accept: [] };
    case 'matching': return { left: ['', '', ''], right: ['', '', ''], pairs: [0, 1, 2] };
    case 'fill_blank': return { blanks: [['']] };
    case 'short_answer': return { keywords: [], model: '' };
    case 'problem_solving': return { answerKind: 'number', answer: '', tolerance: 0.001, unit: '', variable: 'x', steps: [], hints: [] };
  }
}

export function QuestionEditor({ initial: stored, subjectId, topicId, onDone }: { initial: Question | null; subjectId: number; topicId: number | null; onDone: () => void }) {
  // an input box can only hold letters: printed symbols are numbered there
  const [{ box, initial }] = useState(() => { const b = new CutBox(); return { box: b, initial: stored && each({ ...stored }, (s) => b.fold(s)) }; });
  const topics = useDbQuery(() => listTopics(subjectId), [subjectId]);
  const [type, setType] = useState<QuestionType>(initial?.type ?? 'multiple_choice');
  const [difficulty, setDifficulty] = useState<Difficulty>(initial?.difficulty ?? 'medium');
  const [topic, setTopic] = useState<number | null>(initial?.topic_id ?? topicId);
  const [prompt, setPrompt] = useState(initial?.prompt ?? '');
  const [data, setData] = useState<any>(initial?.data ?? defaultData('multiple_choice'));
  const [explanation, setExplanation] = useState(initial?.explanation ?? '');
  const [solution, setSolution] = useState((initial?.solution ?? []).join('\n'));
  const [formula, setFormula] = useState(initial?.formula ?? '');
  const [mistakes, setMistakes] = useState(initial?.common_mistakes ?? '');
  const [source, setSource] = useState(initial?.source_label ?? '');
  const [preview, setPreview] = useState(false);

  const changeType = (t: QuestionType) => { setType(t); setData(defaultData(t)); };
  const set = (k: string, v: any) => setData((d: any) => ({ ...d, [k]: v }));

  const build = (): NewQuestion => each({
    subject_id: subjectId, topic_id: topic, type, difficulty, prompt: prompt.trim(), data: clean(type, data),
    explanation: explanation.trim(), solution: lines(solution), formula: formula.trim(), common_mistakes: mistakes.trim(), objective: '',
    source_document_id: initial?.source_document_id ?? null, source_page: initial?.source_page ?? null,
    source_label: source.trim() || null, origin: initial?.origin ?? 'user',
  } as NewQuestion, (s) => box.unfold(s));

  const validate = (q: NewQuestion): string | null => {
    if (!q.prompt) return 'Write the question.';
    const d = q.data;
    if (type === 'multiple_choice' && (d.choices.length < 2 || d.choices.some((c: string) => !c))) return 'Fill in at least two choices (remove empty ones).';
    if (type === 'identification' && !d.answer) return 'Enter the answer.';
    if (type === 'enumeration' && !d.answers.length) return 'Add at least one item.';
    if (type === 'matching' && (d.left.some((x: string) => !x) || d.right.some((x: string) => !x))) return 'Fill in every matching pair.';
    if (type === 'fill_blank' && (prompt.match(/___/g)?.length ?? 0) !== d.blanks.length) return 'Put one ___ in the question for each blank.';
    if (type === 'fill_blank' && d.blanks.some((b: string[]) => !b.length)) return 'Write an answer for each blank.';
    if (type === 'short_answer' && !d.model) return 'Write a model answer.';
    if (type === 'problem_solving' && !String(d.answer).trim()) return 'Enter the final answer.';
    if (type === 'problem_solving' && d.answerKind === 'number' && !Number.isFinite(Number(d.answer))) return 'The final answer must be a number (e.g. 2.45 or 1.8e-5).';
    if (type === 'modified_true_false' && !d.underlined) return 'Enter the word or phrase that is underlined.';
    if (type === 'modified_true_false' && !prompt.toLowerCase().includes(String(d.underlined).trim().toLowerCase())) return 'The underlined words have to be part of the question.';
    if (type === 'modified_true_false' && !d.answer && !String(d.correction ?? '').trim()) return 'Write what makes the statement true.';
    return null;
  };

  const save = () => {
    const q = build();
    const err = validate(q);
    if (err) { toast('Check the question', err, 'warning'); return; }
    try {
      if (initial && initial.id > 0) updateQuestion(initial.id, q); else insertQuestion(q);
      toast('Question saved');
      onDone();
    } catch (e) { toast('Could not save', (e as Error).message, 'error'); }
  };

  const listEditor = (key: string, arr: string[], label: string) => (
    <Group label={label}>
      <div className="col">
        {arr.map((v, i) => (
          <div key={i} className="row">
            <input className="input" value={v} onChange={(e) => set(key, arr.map((x, k) => (k === i ? e.target.value : x)))} />
            <button className="btn sm" onClick={() => set(key, arr.filter((_, k) => k !== i))} disabled={arr.length <= 1} aria-label="Remove">×</button>
          </div>
        ))}
        <button className="btn sm" onClick={() => set(key, [...arr, ''])}>+ Add</button>
      </div>
    </Group>
  );

  return (
    <div className="col" style={{ maxWidth: 760 }}>
      <div className="row between"><h2 className="pixel" style={{ margin: 0 }}>{initial ? 'Edit question' : 'New question'}</h2><button className="btn" onClick={onDone}>Cancel</button></div>
      <div className="grid three">
        <Field label="Type">
          <select className="input" value={type} onChange={(e) => changeType(e.target.value as QuestionType)} disabled={!!initial}>
            {Object.entries(QUESTION_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Difficulty">
          <select className="input" value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty)}>
            <option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
          </select>
        </Field>
        <Field label="Topic">
          <select className="input" value={topic ?? ''} onChange={(e) => setTopic(e.target.value ? Number(e.target.value) : null)}>
            <option value="">No topic</option>
            {topics.filter((t) => !t.parent_id).flatMap((t) => [t, ...topics.filter((c) => c.parent_id === t.id)]).map((t) => <option key={t.id} value={t.id}>{t.parent_id ? '\u2003' : ''}{t.name}</option>)}
          </select>
        </Field>
      </div>
      <CutKey box={box} />
      <Field label="Question" hint={type === 'fill_blank' ? 'Mark each blank with ___ (three underscores).' : undefined}>
        <textarea className="textarea" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      </Field>

      {type === 'multiple_choice' && (
        <Group label="Choices (mark the right one)">
          <div className="col">
            {data.choices.map((c: string, i: number) => (
              <div className="row" key={i}>
                <input type="radio" name="mc-correct" checked={data.answer === i} onChange={() => set('answer', i)} aria-label={`Choice ${i + 1} is correct`} />
                <input className="input" value={c} onChange={(e) => set('choices', data.choices.map((x: string, k: number) => (k === i ? e.target.value : x)))} placeholder={`Choice ${String.fromCharCode(65 + i)}`} />
                <button className="btn sm" disabled={data.choices.length <= 2} onClick={() => setData({ choices: data.choices.filter((_: string, k: number) => k !== i), answer: data.answer === i ? 0 : data.answer > i ? data.answer - 1 : data.answer })} aria-label={`Remove choice ${i + 1}`}>×</button>
              </div>
            ))}
            <button className="btn sm" onClick={() => set('choices', [...data.choices, ''])} disabled={data.choices.length >= 6}>+ Add choice</button>
          </div>
        </Group>
      )}
      {(type === 'true_false' || type === 'modified_true_false') && (
        <div className="row">
          <label className="check"><input type="radio" checked={data.answer === true} onChange={() => set('answer', true)} /> True</label>
          <label className="check"><input type="radio" checked={data.answer === false} onChange={() => set('answer', false)} /> False</label>
        </div>
      )}
      {type === 'modified_true_false' && (
        <div className="grid two">
          <Field label="Underlined words (as they stand in the question)"><input className="input" value={data.underlined} onChange={(e) => set('underlined', e.target.value)} /></Field>
          <Field label="What makes it true (when it is false)"><input className="input" value={data.correction ?? ''} onChange={(e) => set('correction', e.target.value)} /></Field>
        </div>
      )}
      {type === 'identification' && (
        <div className="grid two">
          <Field label="Answer"><input className="input" value={data.answer} onChange={(e) => set('answer', e.target.value)} /></Field>
          <Field label="Other right answers, with commas between them"><ListInput value={data.accept ?? []} onChange={(v) => set('accept', v)} /></Field>
        </div>
      )}
      {type === 'enumeration' && (
        <>
          {listEditor('answers', data.answers, 'Items')}
          <label className="check"><input type="checkbox" checked={!!data.ordered} onChange={(e) => set('ordered', e.target.checked)} /> Order matters</label>
        </>
      )}
      {type === 'matching' && (
        <Group label="Pairs (each row belongs together; the quiz mixes them)">
          <div className="col">
            {data.left.map((l: string, i: number) => (
              <div className="row" key={i}>
                <input className="input" value={l} placeholder="Left" onChange={(e) => set('left', data.left.map((x: string, k: number) => (k === i ? e.target.value : x)))} />
                <span>↔</span>
                <input className="input" value={data.right[i] ?? ''} placeholder="Right" onChange={(e) => set('right', data.left.map((_: string, k: number) => (k === i ? e.target.value : data.right[k] ?? '')))} />
                <button className="btn sm" disabled={data.left.length <= 2} onClick={() => { const keep = (_: any, k: number) => k !== i; const left = data.left.filter(keep); setData({ left, right: data.right.filter(keep), pairs: left.map((_: string, k: number) => k) }); }} aria-label={`Remove pair ${i + 1}`}>×</button>
              </div>
            ))}
            <button className="btn sm" onClick={() => setData({ left: [...data.left, ''], right: [...data.right, ''], pairs: [...data.left, ''].map((_: string, k: number) => k) })}>+ Add pair</button>
          </div>
        </Group>
      )}
      {type === 'fill_blank' && (
        <Group label="The answer for each blank (more than one: put commas between them)">
          <div className="col">
            {data.blanks.map((b: string[], i: number) => (
              <div className="row" key={`${data.blanks.length}-${i}`}>
                <span className="small nowrap">Blank {i + 1}</span>
                <ListInput value={b.filter(Boolean)} onChange={(v) => set('blanks', data.blanks.map((x: string[], k: number) => (k === i ? v : x)))} />
                <button className="btn sm" disabled={data.blanks.length <= 1} onClick={() => set('blanks', data.blanks.filter((_: any, k: number) => k !== i))} aria-label={`Remove blank ${i + 1}`}>×</button>
              </div>
            ))}
            <button className="btn sm" onClick={() => set('blanks', [...data.blanks, ['']])}>+ Add blank</button>
          </div>
        </Group>
      )}
      {type === 'short_answer' && (
        <>
          <Field label="Model answer"><textarea className="textarea" value={data.model} onChange={(e) => set('model', e.target.value)} /></Field>
          <Field label="Key words the answer should have, with commas between them"><ListInput value={data.keywords} onChange={(v) => set('keywords', v)} /></Field>
        </>
      )}
      {type === 'problem_solving' && (
        <div className="grid three">
          <Field label="Answer kind">
            <select className="input" value={data.answerKind} onChange={(e) => set('answerKind', e.target.value)}>
              <option value="number">Number</option><option value="expression">Expression</option><option value="text">Text</option>
            </select>
          </Field>
          <Field label="Final answer"><input className="input mono" value={data.answer} onChange={(e) => set('answer', e.target.value)} /></Field>
          {data.answerKind === 'number' && <Field label="Unit"><input className="input" value={data.unit ?? ''} onChange={(e) => set('unit', e.target.value)} /></Field>}
          {data.answerKind === 'number' && <Field label="How exact"><select className="input" value={data.tolerance ?? 0.001} onChange={(e) => set('tolerance', Number(e.target.value))}>{[...new Set([0, 0.001, 0.01, 0.02, 0.05, Number(data.tolerance ?? 0.001)])].sort((a, b) => a - b).map((t) => <option key={t} value={t}>{t ? `within ${+(t * 100).toFixed(3)}%` : 'exactly'}</option>)}</select></Field>}
          {data.answerKind === 'expression' && <Field label="Variable(s)"><input className="input" value={data.variable ?? 'x'} onChange={(e) => set('variable', e.target.value)} /></Field>}
        </div>
      )}

      <Field label="Explanation"><textarea className="textarea" value={explanation} onChange={(e) => setExplanation(e.target.value)} /></Field>
      <Field label="Worked solution (one step per line)"><textarea className="textarea" value={solution} onChange={(e) => setSolution(e.target.value)} /></Field>
      <div className="grid two">
        <Field label="Formula used"><input className="input" value={formula} onChange={(e) => setFormula(e.target.value)} /></Field>
        <Field label="Where it comes from (optional)"><input className="input" value={source} onChange={(e) => setSource(e.target.value)} /></Field>
      </div>
      <Field label="Common mistake"><input className="input" value={mistakes} onChange={(e) => setMistakes(e.target.value)} /></Field>
      <div className="row">
        <button className="btn primary" onClick={save}>Save question</button>
        <button className="btn" onClick={() => setPreview((p) => !p)} aria-pressed={preview}>Preview</button>
      </div>
      {preview && (() => { const q = build(); const err = validate(q); return err ? <div className="hint-bubble">{err}</div> : <div className="card"><QuestionView q={{ ...q, id: -1, created_at: '' }} onAnswered={() => {}} /></div>; })()}
    </div>
  );
}

function clean(type: QuestionType, d: any): any {
  switch (type) {
    case 'multiple_choice': return { choices: d.choices.map((c: string) => c.trim()), answer: d.answer };
    case 'enumeration': return { ...d, answers: d.answers.map((a: string) => a.trim()).filter(Boolean) };
    case 'fill_blank': return { ...d, blanks: d.blanks.map((b: string[]) => b.map((x) => x.trim()).filter(Boolean)) };
    case 'matching': return { left: d.left.map((x: string) => x.trim()), right: d.right.map((x: string) => x.trim()), pairs: d.left.map((_: string, i: number) => i) };
    default: return d;
  }
}
