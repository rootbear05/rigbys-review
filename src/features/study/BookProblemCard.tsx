// One exercise of a textbook: its text and figures as they are printed, the formulas as a hint, and a way to say it is done.
import { useState } from 'react';
import { toast } from '@/components/ui';
import { XP_RULES } from '@/config/rewards';
import { play } from '@/services/sound';
import { useCompanion } from '@/stores/companionStore';
import { markActivity } from '@/stores/timerStore';
import { topicLabel } from '@/features/practice/engine';
import { CoachCtx, Item } from './LessonItems';
import { solveBookProblem, type BookProblem } from './bookProblems';

const plain = (subjectId: number) => ({ on: false, re: null, keys: new Set<string>(), flash: null, oneFile: false, subjectId });

export function BookProblemCard({ p, solved, subjectId, onNext }: { p: BookProblem; solved: boolean; subjectId: number; onNext: () => void }) {
  const [help, setHelp] = useState(false);
  const react = useCompanion((s) => s.react);
  const done = () => {
    markActivity();
    const paid = solveBookProblem(p);
    play('correct');
    react('correct');
    toast(`${p.title} is done!`, paid ? `+${XP_RULES.perCorrect.medium} XP, +${XP_RULES.coinsPerCorrect.easy} coin` : 'You already earned the reward for this problem.', paid ? 'reward' : 'info');
    onNext();
  };
  return (
    <CoachCtx.Provider value={plain(subjectId)}>
      <div className="card col book-problem">
        <div className="row wrap"><span className="badge">Printed in your file</span>{solved && <span className="badge good">Solved</span>}<span className="small muted">{topicLabel(p.topicId)}</span></div>
        {p.items.map((it, i) => <Item key={`${p.key}-${i}`} it={it} />)}
        {help && (
          <div className="hint-bubble col">
            <strong className="pixel">Key formulas of this part</strong>
            {p.formulas.map((it, i) => <Item key={i} it={it} />)}
          </div>
        )}
        <div className="row wrap">
          <button className="btn primary" onClick={done}>I solved it</button>
          {p.formulas.length > 0 && <button className="btn" aria-expanded={help} onClick={() => { setHelp(!help); if (!help) { play('hint'); react('hint'); } }}>{help ? 'Hide the formulas' : 'Show the key formulas'}</button>}
          <button className="btn ghost" onClick={() => { play('click'); markActivity(); onNext(); }}>Another one ▸</button>
        </div>
        <p className="tiny muted" style={{ margin: 0 }}>Work on paper. The file prints no answer to this problem, so compare your work with the formulas and pages of the lesson.</p>
      </div>
    </CoachCtx.Provider>
  );
}
