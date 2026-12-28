// Scientific calculator (parses math only — never evaluates code) + unit converter.
// Powers and roots are typed into boxes (xʸ, x², √, ⁿ√ keys), so the screen never shows ^ or sqrt.
import { useEffect, useRef, useState } from 'react';
import type { AppProps } from '@/app/registry';
import { Tabs, Field } from '@/components/ui';
import { evaluate, fmt } from '@/services/math';
import { parseNumber } from '@/features/practice/evaluate';
import { play } from '@/services/sound';
import { getSetting, setSetting } from '@/database/repos/settings';
import { markActivity } from '@/stores/timerStore';
import { MathInput, MathView } from '@/components/MathInput';
import { emptyMath, mathInsert, mathInsertBox, mathInsertText, mathBackspace, mathIsEmpty, serializeMath, type MathState, type MRow } from '@/services/mathInput';
import { supify } from '@/utils/superscript';

type Mode = 'deg' | 'rad';

const R = Math.PI / 180;
/** Degree-mode trig: functions in the scope take precedence over the built-ins. */
const DEG_SCOPE = {
  sin: (x: number) => Math.sin(x * R), cos: (x: number) => Math.cos(x * R), tan: (x: number) => Math.tan(x * R),
  sec: (x: number) => 1 / Math.cos(x * R), csc: (x: number) => 1 / Math.sin(x * R), cot: (x: number) => 1 / Math.tan(x * R),
  asin: (x: number) => Math.asin(x) / R, acos: (x: number) => Math.acos(x) / R, atan: (x: number) => Math.atan(x) / R,
};

function calc(expr: string, mode: Mode, ans: number): number {
  const e = expr.replace(/\bAns\b/g, `(${ans})`);
  let v = evaluate(e, mode === 'deg' ? { ...DEG_SCOPE } : {});
  if (typeof v === 'boolean') v = v ? 1 : 0;
  if (typeof v !== 'number') throw new Error('Result is not a number');
  return v;
}

/** A key either types a token or inserts a structured box (power / root) with slots to fill. */
type Key = { k: string; ins?: string; cls?: string; title?: string; box?: () => (s: MathState) => MathState };
const powBox = (opts: Parameters<typeof mathInsertBox>[2] = {}) => () => (s: MathState) => mathInsertBox(s, 'pow', opts);

const KEYS: Key[][] = [
  [{ k: 'sin', ins: 'sin(' }, { k: 'cos', ins: 'cos(' }, { k: 'tan', ins: 'tan(' }, { k: 'ln', ins: 'ln(' }, { k: 'log', ins: 'log10(' }],
  [{ k: 'sin⁻¹', ins: 'asin(' }, { k: 'cos⁻¹', ins: 'acos(' }, { k: 'tan⁻¹', ins: 'atan(' }, { k: 'eˣ', title: 'e to a power', box: powBox({ base: ['e'] }) }, { k: '10ˣ', title: '10 to a power', box: powBox({ base: ['1', '0'] }) }],
  [{ k: 'x²', title: 'Square', box: powBox({ exp: ['2'], caretAfter: true }) }, { k: 'xʸ', title: 'Power: type the base, then the exponent in the box', box: powBox() },
    { k: '√', title: 'Square root: type the value in the box', box: () => (s) => mathInsertBox(s, 'sqrt') },
    { k: 'ⁿ√', title: 'n-th root: type n, then the value', box: () => (s) => mathInsertBox(s, 'root') }, { k: 'n!', ins: '!' }],
  [{ k: '(' }, { k: ')' }, { k: 'π', ins: 'pi' }, { k: 'e' }, { k: '×10ⁿ', title: 'Scientific notation, e.g. 1.8 ×10ⁿ −5', box: () => (s) => mathInsertBox(mathInsert(s, '*'), 'pow', { base: ['1', '0'] }) }],
  [{ k: '7' }, { k: '8' }, { k: '9' }, { k: 'DEL', cls: 'danger' }, { k: 'AC', cls: 'danger' }],
  [{ k: '4' }, { k: '5' }, { k: '6' }, { k: '×', ins: '*' }, { k: '÷', ins: '/' }],
  [{ k: '1' }, { k: '2' }, { k: '3' }, { k: '+' }, { k: '−', ins: '-' }],
  [{ k: '0' }, { k: '.' }, { k: 'Ans' }, { k: 'mod', ins: ' mod ' }, { k: '=', cls: 'primary' }],
];

/** expr: what the engine parsed; view: the structured input so history shows boxes, not ^ or sqrt */
interface Hist { expr: string; result: string; view?: MRow; value?: number }
/** a number as it can be typed, also a very small one */
const typed = (v: number) => (v < 0 ? `(${v})` : String(v));

function Calculator() {
  const [m, setM] = useState<MathState>(emptyMath);
  const [result, setResult] = useState('0');
  const [mode, setMode] = useState<Mode>(() => (getSetting<Mode>('calcMode', 'deg')));
  const [hist, setHist] = useState<Hist[]>(() => getSetting<Hist[]>('calcHistory', []));
  const [ans, setAns] = useState(() => hist[0]?.value ?? 0);
  const [mem, setMem] = useState(0);
  /** the number behind the text on the screen */
  const value = useRef(0);
  const [err, setErr] = useState('');
  const inputRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setSetting('calcMode', mode); }, [mode]);

  // live preview
  useEffect(() => {
    if (mathIsEmpty(m)) { setErr(''); return; }
    try { const v = calc(serializeMath(m.row), mode, ans); value.current = v; setResult(fmt(v, 10)); setErr(''); } catch { /* wait for complete input */ }
  }, [m, mode, ans]);

  const press = (key: Key) => {
    play('click');
    markActivity();
    if (key.k === 'AC') { value.current = 0; setM(emptyMath()); setResult('0'); setErr(''); return; }
    if (key.k === 'DEL') { setM((s) => mathBackspace(s)); return; }
    if (key.k === '=') { equals(); return; }
    setM((s) => (key.box ? key.box()(s) : mathInsert(s, key.ins ?? key.k)));
    inputRef.current?.focus();
  };

  const equals = () => {
    if (mathIsEmpty(m)) return;
    try {
      const expr = serializeMath(m.row);
      const v = calc(expr, mode, ans);
      const r = fmt(v, 12);
      value.current = v;
      setResult(r); setAns(v); setErr('');
      const h = [{ expr, result: r, view: m.row, value: v }, ...hist].slice(0, 30);
      setHist(h); setSetting('calcHistory', h);
      setM(emptyMath());
    } catch (e) {
      setErr((e as Error).message.replace(/^Undefined symbol/, 'Unknown name'));
      play('error');
    }
  };

  return (
    <div className="col" style={{ padding: 12, height: '100%' }}>
      <div className="inset lcd calc-screen">
        <div className="row between tiny hud"><span>{mode.toUpperCase()}</span><span>{mem !== 0 ? 'M' : ''}</span></div>
        <MathInput ref={inputRef} value={m} onChange={setM} onEnter={equals} onEscape={() => setM(emptyMath())} label="Expression" placeholder="0" className="calc-math" autoFocus />
        <div style={{ textAlign: 'right', fontSize: '2rem', lineHeight: 1 }} aria-live="polite">{err ? <span className="bad small">{err}</span> : result}</div>
      </div>
      <div className="row wrap">
        <button className="btn sm" aria-pressed={mode === 'deg'} onClick={() => setMode('deg')}>DEG</button>
        <button className="btn sm" aria-pressed={mode === 'rad'} onClick={() => setMode('rad')}>RAD</button>
        <span className="grow" />
        <button className="btn sm" onClick={() => setMem(0)} title="Memory clear">MC</button>
        <button className="btn sm" onClick={() => setM((s) => mathInsertText(s, typed(mem)))} title="Memory recall">MR</button>
        <button className="btn sm" onClick={() => setMem((x) => x + value.current)} title="Add result to memory">M+</button>
        <button className="btn sm" onClick={() => setMem((x) => x - value.current)} title="Subtract result from memory">M−</button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6 }}>
        {KEYS.flat().map((key) => (
          <button key={key.k} className={`btn ${key.cls ?? ''} ${key.box ? 'calc-box-key' : ''}`} style={{ minHeight: 38, padding: 2 }} title={key.title} aria-label={key.title ?? key.k} onClick={() => press(key)}>{key.k}</button>
        ))}
      </div>
      {hist.length > 0 && (
        <details className="grow" style={{ minHeight: 0, overflow: 'auto' }}>
          <summary className="pixel small">History ({hist.length})</summary>
          <ul className="list">
            {hist.map((h, i) => (
              <li key={i}>
                <button className="list-item small" onClick={() => setM((s) => mathInsertText(s, typed(h.value ?? parseNumber(h.result) ?? 0)))} title="Use this result">
                  <span className="grow">{h.view ? <MathView row={h.view} /> : <span className="mono">{supify(h.expr)}</span>}</span><strong className="mono">= {h.result}</strong>
                </button>
              </li>
            ))}
          </ul>
          <button className="btn sm mt" onClick={() => { setHist([]); setSetting('calcHistory', []); }}>Clear history</button>
        </details>
      )}
    </div>
  );
}

// ---------------- unit converter ----------------
const UNITS: Record<string, { label: string; units: Record<string, number>; temp?: boolean }> = {
  length: { label: 'Length', units: { m: 1, cm: 0.01, mm: 0.001, km: 1000, pm: 1e-12, nm: 1e-9, 'Å': 1e-10, in: 0.0254, ft: 0.3048 } },
  mass: { label: 'Mass', units: { kg: 1, g: 0.001, mg: 1e-6, u: 1.66053906660e-27, lb: 0.45359237 } },
  volume: { label: 'Volume', units: { L: 1, mL: 0.001, 'cm³': 0.001, 'm³': 1000, 'dm³': 1 } },
  pressure: { label: 'Pressure', units: { atm: 1, kPa: 1 / 101.325, Pa: 1 / 101325, mmHg: 1 / 760, torr: 1 / 760, bar: 1 / 1.01325 } },
  energy: { label: 'Energy', units: { J: 1, kJ: 1000, cal: 4.184, kcal: 4184, eV: 1.602176634e-19, MeV: 1.602176634e-13 } },
  time: { label: 'Time', units: { s: 1, min: 60, h: 3600, d: 86400, y: 3.15576e7 } },
  temp: { label: 'Temperature', units: { '°C': 1, K: 1, '°F': 1 }, temp: true },
};

function toKelvin(v: number, u: string) { return u === 'K' ? v : u === '°C' ? v + 273.15 : (v - 32) * 5 / 9 + 273.15; }
function fromKelvin(k: number, u: string) { return u === 'K' ? k : u === '°C' ? k - 273.15 : (k - 273.15) * 9 / 5 + 32; }

function Converter() {
  const [cat, setCat] = useState('length');
  const c = UNITS[cat];
  const keys = Object.keys(c.units);
  const [from, setFrom] = useState(keys[0]);
  const [to, setTo] = useState(keys[1]);
  const [val, setVal] = useState('1');
  const v = parseNumber(val) ?? NaN;
  const f = keys.includes(from) ? from : keys[0];
  const t = keys.includes(to) ? to : keys[1];
  const out = !Number.isFinite(v) ? '—' : c.temp ? fmt(fromKelvin(toKelvin(v, f), t), 8) : fmt((v * c.units[f]) / c.units[t], 8);
  return (
    <div className="col" style={{ padding: 12 }}>
      <Field label="Quantity">
        <select className="input" value={cat} onChange={(e) => { setCat(e.target.value); const k = Object.keys(UNITS[e.target.value].units); setFrom(k[0]); setTo(k[1]); }}>
          {Object.entries(UNITS).map(([k, u]) => <option key={k} value={k}>{u.label}</option>)}
        </select>
      </Field>
      <div className="row">
        <input className="input mono" value={val} onChange={(e) => setVal(e.target.value)} inputMode="decimal" aria-label="Value" />
        <select className="input" style={{ width: 100 }} value={f} onChange={(e) => setFrom(e.target.value)} aria-label="From unit">{keys.map((k) => <option key={k}>{k}</option>)}</select>
      </div>
      <button className="btn sm" onClick={() => { setFrom(t); setTo(f); }} style={{ alignSelf: 'center' }}>⇅ swap</button>
      <div className="row">
        <div className="inset lcd grow" style={{ fontSize: '1.5rem' }} aria-live="polite">{out}</div>
        <select className="input" style={{ width: 100 }} value={t} onChange={(e) => setTo(e.target.value)} aria-label="To unit">{keys.map((k) => <option key={k}>{k}</option>)}</select>
      </div>
      <small className="muted">Handy before a formula: pm → cm before you cube it, mL → L before you count moles.</small>
    </div>
  );
}

export default function CalculatorApp(_: AppProps) {
  const [tab, setTab] = useState<'calc' | 'units'>('calc');
  return (
    <div className="col" style={{ height: '100%', gap: 0 }}>
      <Tabs tabs={[{ id: 'calc', label: 'Scientific' }, { id: 'units', label: 'Units' }]} value={tab} onChange={setTab} />
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>{tab === 'calc' ? <Calculator /> : <Converter />}</div>
    </div>
  );
}
