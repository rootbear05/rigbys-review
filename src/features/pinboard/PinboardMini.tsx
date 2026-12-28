// Board widget: a small map of the Progress Board (cards coloured by status, strings by subject).
import { useDbQuery } from '@/hooks/useDb';
import { openApp } from '@/stores/shellStore';
import { loadPinboard, stringPath, CARD_W, CARD_H, type PinSubject } from './pinboardData';
import './pinboard.css';

const FILL = { new: '#FBF7EC', learning: '#F6E3A6', mastered: '#BFD9A8' } as const;
const STEP_X = 186, STEP_Y = 132, WIDE = 4;

/** The real board has one long lane per subject. Here the cards fill the widget row by row, so it stays readable with one subject or with twenty. */
function mapLayout(data: PinSubject[]) {
  const n = data.reduce((k, s) => k + 1 + s.topics.length, 0);
  const cols = Math.max(4, Math.ceil(Math.sqrt((n * WIDE * STEP_Y) / STEP_X)));
  let i = 0;
  const next = () => { const c = { row: Math.floor(i / cols), x: 14 + (i % cols) * STEP_X, y: 14 + Math.floor(i / cols) * STEP_Y + (i % 2 ? 16 : 0) }; i++; return { ...c, pin: { x: c.x + CARD_W / 2, y: c.y + 8 } }; };
  const lanes = data.map((s) => ({ s, spots: [next(), ...s.topics.map(next)] }));
  return { lanes, width: 28 + Math.max(4, Math.min(cols, i)) * STEP_X, height: 30 + Math.max(1, Math.ceil(i / cols)) * STEP_Y };
}

export function PinboardMini() {
  const data = useDbQuery(() => loadPinboard(), []) ?? [];
  const map = mapLayout(data);
  const total = data.reduce((n, s) => n + s.topics.length, 0);
  const mastered = data.reduce((n, s) => n + s.topics.filter((t) => t.status === 'mastered').length, 0);
  // overall progress: every topic's mastery averaged, so it moves as soon as you start practising
  const overall = total ? Math.round((data.reduce((n, s) => n + s.topics.reduce((m, t) => m + t.mastery, 0), 0) / total) * 100) : 0;
  return (
    <button className="pin-mini" onClick={() => openApp('pinboard')} aria-label={`Progress board: ${overall}% overall, ${mastered} of ${total} topics mastered. Open the board.`}>
      <svg viewBox={`0 0 ${map.width} ${map.height}`} preserveAspectRatio="xMidYMid meet" aria-hidden>
        {map.lanes.map(({ s, spots }) => {
          const color = s.subject.color || '#C4675A';
          return (
            <g key={s.subject.id}>
              {spots.slice(1).map((p, j) => (p.row === spots[j].row ? <path key={j} d={stringPath(spots[j].pin, p.pin)} style={{ stroke: `color-mix(in srgb, ${color} 65%, #4a2a18)` }} strokeWidth={7} fill="none" /> : null))}
              <rect x={spots[0].x} y={spots[0].y} width={150} height={60} fill={color} stroke="#354936" strokeWidth={5} />
              {s.topics.map((t, j) => <rect key={t.topic.id} x={spots[j + 1].x} y={spots[j + 1].y} width={CARD_W} height={CARD_H} fill={FILL[t.status]} stroke="#354936" strokeWidth={5} />)}
              {spots.map((p, j) => <circle key={`p${j}`} cx={p.pin.x} cy={p.pin.y} r={10} fill={color} stroke="#354936" strokeWidth={4} />)}
            </g>
          );
        })}
      </svg>
      <span className="pin-mini-cap tiny">{total ? <><strong>{overall}%</strong> overall · {mastered}/{total} mastered</> : 'Every topic gets a card here'}</span>
    </button>
  );
}
