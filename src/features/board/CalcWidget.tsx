// The small calculator on the board. In its own file, because the maths library is big and only needed here.
import { useMemo, useRef, useState } from 'react';
import { MathInput } from '@/components/MathInput';
import { evaluate, fmt } from '@/services/math';
import { emptyMath, mathInsert, mathInsertBox, mathInsertText, mathIsEmpty, serializeMath, type MathState } from '@/services/mathInput';

const KEYS: [string, string, (s: MathState) => MathState][] = [
  ['xʸ', 'Power: type the base, then the exponent', (m) => mathInsertBox(m, 'pow')],
  ['x²', 'Square', (m) => mathInsertBox(m, 'pow', { exp: ['2'], caretAfter: true })],
  ['√', 'Square root', (m) => mathInsertBox(m, 'sqrt')],
  ['ⁿ√', 'n-th root', (m) => mathInsertBox(m, 'root')],
  ['π', 'Pi', (m) => mathInsert(m, 'pi')],
];

export default function CalcWidget() {
  const [m, setM] = useState<MathState>(emptyMath);
  const ref = useRef<HTMLDivElement>(null);
  const result = useMemo(() => {
    if (mathIsEmpty(m)) return '';
    try {
      const v = evaluate(serializeMath(m.row));
      return typeof v === 'number' ? fmt(v, 10) : String(v);
    } catch { return '…'; }
  }, [m]);
  return (
    <div className="w-calc">
      <MathInput ref={ref} value={m} onChange={setM} label="Quick calculation (radians)" placeholder="type a calculation" className="w-calc-in"
        onEnter={() => { if (result && result !== '…') setM(mathInsertText(emptyMath(), result)); }} onEscape={() => setM(emptyMath())} />
      <div className="w-calc-row">
        <div className="w-calc-keys">
          {KEYS.map(([k, t, f]) => <button key={k} className="btn sm" title={t} aria-label={t} onClick={() => { setM(f); ref.current?.focus(); }}>{k}</button>)}
          <button className="btn sm ghost" title="Clear" aria-label="Clear" onClick={() => setM(emptyMath())}>C</button>
        </div>
        <div className="w-calc-out lcd" aria-live="polite">= {result || '0'}</div>
      </div>
    </div>
  );
}
