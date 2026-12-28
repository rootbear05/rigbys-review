// Chess against "Le Rigby", Rigby's French cousin: click a piece, then one of the marked squares.
// He thinks in a background worker, comments on the game, and keeps your best win (fewest moves).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppProps } from '@/app/registry';
import { addMinigameRecord, bestRecord } from '@/database/repos/misc';
import { useDbQuery } from '@/hooks/useDb';
import { play as sound } from '@/services/sound';
import { checkAchievements } from '@/services/rewards';
import { useSettings } from '@/stores/settingsStore';
import { useShell } from '@/stores/shellStore';
import { useTypewriter } from '@/features/companion/useTypewriter';
import {
  START_FEN, parseFen, toFen, legalMoves, makeMove, outcome, san, inCheck, kingSquare, posKey, sqName, bestMove, typeOf, colorOf,
  type Position, type Move, type Color, type Level, type Outcome, type Piece,
} from './engine';
import { PieceSprite } from './pieces';
import { LeRigbySprite } from './LeRigby';
import './chess.css';

interface Ply { pos: Position; move: Move; san: string }
const NAMES: Record<string, string> = { P: 'pawn', N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king' };
const LEVELS: { id: Level; label: string; hint: string }[] = [
  { id: 'easy', label: 'Croissant', hint: 'Easy: he looks one move ahead and sometimes daydreams' },
  { id: 'medium', label: 'Café au lait', hint: 'Medium: he looks two moves ahead' },
  { id: 'hard', label: 'Grand Maître', hint: 'Hard: he looks four moves ahead' },
];
const LINES = {
  start: ['Bonjour, mon ami! Shall we play?', 'Ah, a challenger! Let us begin, oui?', 'I have my baguette, you have your wits. Allons-y!'],
  thinking: ['Hmm… *nibbles baguette*', 'Let me think, s’il vous plaît…', 'Voyons, voyons…'],
  youTake: ['Sacrebleu! My poor {p}!', 'Oh là là… you took my {p}.', 'Hmph. I did not need that {p} anyway.'],
  heTakes: ['Merci for the {p}!', 'Ha! Your {p} is mine, mon ami.', 'Délicieux, like a fresh croissant.'],
  heChecks: ['Échec! That means “check”, mon ami.', 'Check! Mind your king, hein?'],
  youCheck: ['Non, non, non! My king!', 'Check? How rude… but clever.'],
  quiet: ['Intéressant…', 'A bold move, mon ami.', 'Ah, I see what you are doing.', 'Hmm, très bien.'],
  heWins: ['Échec et mat! Checkmate. Bien joué, though.', 'Victoire! Another game? I will go easy… peut-être.'],
  youWin: ['Magnifique! You beat Le Rigby. I salute you with my baguette!', 'Incroyable… checkmate. Bravo, mon ami!'],
  draw: ['A draw? Très diplomatique.', 'Nobody wins, nobody loses. C’est la vie.'],
  resign: ['You resign? Next time, courage!'],
  undo: ['A take-back? Bon, just this once.'],
};
const pick = (k: keyof typeof LINES, p?: Piece) => {
  const arr = LINES[k];
  return arr[Math.floor(Math.random() * arr.length)].replace('{p}', p ? NAMES[typeOf(p)] : '');
};
const OUTCOME_TEXT: Record<Outcome['kind'], string> = {
  checkmate: 'Checkmate', stalemate: 'Stalemate: a draw', fifty: 'Draw by the 50-move rule', material: 'Draw: not enough pieces to mate', repetition: 'Draw by repetition',
};

/** asks the worker for Le Rigby's move; falls back to the main thread where workers are unavailable */
function useThinker() {
  const worker = useRef<Worker | null>(null);
  const waiting = useRef(new Map<number, { res: (m: Move | null) => void; p: Position; level: Level }>());
  const nextId = useRef(1);
  useEffect(() => {
    try {
      const w = new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<{ id: number; move: Move | null }>) => {
        waiting.current.get(e.data.id)?.res(e.data.move);
        waiting.current.delete(e.data.id);
      };
      // it could not start: he thinks right here instead, so that the game never stands still
      w.onerror = () => {
        if (worker.current !== w) return;
        worker.current = null; w.terminate();
        for (const { res, p, level } of waiting.current.values()) setTimeout(() => res(bestMove(p, level)), 0);
        waiting.current.clear();
      };
      worker.current = w;
    } catch { worker.current = null; }
    return () => { worker.current?.terminate(); worker.current = null; waiting.current.clear(); };
  }, []);
  return useCallback((p: Position, level: Level) => new Promise<Move | null>((res) => {
    if (!worker.current) { setTimeout(() => res(bestMove(p, level)), 0); return; }
    const id = nextId.current++;
    waiting.current.set(id, { res, p, level });
    worker.current.postMessage({ id, fen: toFen(p), level });
  }), []);
}

export default function ChessApp(_: AppProps) {
  const mobile = useShell((st) => st.mobile);
  const [level, setLevel] = useState<Level>('easy');
  const [youAre, setYouAre] = useState<Color>('w');
  const [plies, setPlies] = useState<Ply[]>([]);
  const [start, setStart] = useState<Position>(() => parseFen(START_FEN));
  const [sel, setSel] = useState<number | null>(null);
  const [promo, setPromo] = useState<Move[] | null>(null);
  const [thinking, setThinking] = useState(false);
  const [resigned, setResigned] = useState(false);
  const [tookBack, setTookBack] = useState(false);
  const [line, setLine] = useState(() => pick('start'));
  const game = useRef(0); // bumps on every new game / take-back so a late answer from the worker is ignored
  const think = useThinker();
  const voice = useSettings((s) => s.settings.dialogue.voice);
  const { shown, done } = useTypewriter(line, { voice, pitch: 1.1 });
  const best = useDbQuery(() => bestRecord('chess', 'moves'), [plies.length === 0]);

  const pos = plies.length ? plies[plies.length - 1].pos : start;
  const keys = useMemo(() => [posKey(start), ...plies.map((p) => posKey(p.pos))], [start, plies]);
  const result = useMemo(() => outcome(pos, keys), [pos, keys]);
  const over = !!result || resigned;
  const moves = useMemo(() => (over ? [] : legalMoves(pos)), [pos, over]);
  const yourTurn = pos.turn === youAre && !over && !thinking;
  const last = plies[plies.length - 1]?.move;
  const checkSq = inCheck(pos) ? kingSquare(pos.board, pos.turn) : -1;

  const say = (l: string) => setLine(l);

  // results: record a win (fewest of your moves), unless take-backs were used
  const recorded = useRef(false);
  useEffect(() => {
    if (!result || recorded.current) return;
    recorded.current = true;
    if (result.kind === 'checkmate') {
      if (result.winner === youAre) {
        sound('levelup'); say(pick('youWin'));
        const yourMoves = Math.ceil(plies.length / 2);
        if (!tookBack) addMinigameRecord('chess', 'moves', yourMoves, { level, color: youAre });
        addMinigameRecord('chess', 'win', 1, { level, assisted: tookBack });
        try { checkAchievements(); } catch { /* */ }
      } else { sound('error'); say(pick('heWins')); }
    } else say(pick('draw'));
  }, [result]); // eslint-disable-line react-hooks/exhaustive-deps

  const commit = useCallback((p: Position, m: Move, byYou: boolean) => {
    const ply: Ply = { pos: makeMove(p, m), move: m, san: san(p, m) };
    setPlies((xs) => [...xs, ply]);
    sound(m.captured ? 'flag' : 'click');
    if (outcome(ply.pos)) return;
    if (inCheck(ply.pos)) say(pick(byYou ? 'youCheck' : 'heChecks'));
    else if (m.captured) say(pick(byYou ? 'youTake' : 'heTakes', m.captured));
    else if (byYou && Math.random() < 0.2) say(pick('quiet'));
  }, []);

  // Le Rigby's turn
  useEffect(() => {
    if (over || pos.turn === youAre) return;
    const g = game.current;
    let cancelled = false;
    setThinking(true);
    if (Math.random() < 0.35) say(pick('thinking'));
    const t0 = Date.now();
    think(pos, level).then((m) => {
      const wait = Math.max(0, 550 - (Date.now() - t0)); // a short pause so his reply doesn't feel instant
      setTimeout(() => {
        if (cancelled || g !== game.current) return;
        setThinking(false);
        if (m) commit(pos, m, false);
      }, wait);
    });
    return () => { cancelled = true; };
  }, [pos, youAre, over, level, think, commit]);

  const newGame = (color = youAre) => {
    game.current++;
    recorded.current = false;
    setYouAre(color); setStart(parseFen(START_FEN)); setPlies([]); setSel(null); setPromo(null);
    setThinking(false); setResigned(false); setTookBack(false); say(pick('start'));
  };
  const takeBack = () => {
    // back to your previous turn: undo his reply and your move
    let n = plies.length;
    if (!n) return;
    game.current++;
    setThinking(false);
    const lastMover = (i: number) => colorOf(plies[i].move.piece);
    if (lastMover(n - 1) !== youAre) n--;
    if (n > 0 && lastMover(n - 1) === youAre) n--;
    setPlies(plies.slice(0, n)); setSel(null); setPromo(null); setTookBack(true); setResigned(false);
    recorded.current = false;
    say(pick('undo'));
  };
  const resign = () => { if (over) return; game.current++; setThinking(false); setResigned(true); recorded.current = true; sound('error'); say(pick('resign')); };

  const click = (sq: number) => {
    if (!yourTurn || promo) return;
    const pc = pos.board[sq];
    if (sel !== null) {
      const ms = moves.filter((m) => m.from === sel && m.to === sq);
      if (ms.length > 1) { setPromo(ms); return; }
      if (ms.length === 1) { setSel(null); commit(pos, ms[0], true); return; }
    }
    if (pc && colorOf(pc) === youAre && moves.some((m) => m.from === sq)) { setSel(sq === sel ? null : sq); return; }
    setSel(null);
  };
  const targets = new Set(sel === null ? [] : moves.filter((m) => m.from === sel).map((m) => m.to));

  const order = Array.from({ length: 64 }, (_, i) => (youAre === 'w' ? i : 63 - i));
  const taken = (by: Color) => plies.filter((p) => p.move.captured && colorOf(p.move.piece) === by).map((p) => p.move.captured!);
  const status = resigned ? 'You resigned: Le Rigby wins'
    : result ? (result.kind === 'checkmate' ? `${OUTCOME_TEXT.checkmate}! ${result.winner === youAre ? 'You win' : 'Le Rigby wins'}` : OUTCOME_TEXT[result.kind])
    : thinking ? 'Le Rigby is thinking…' : pos.turn === youAre ? (checkSq >= 0 ? 'Your move: you are in check!' : 'Your move') : '';
  const won = result?.kind === 'checkmate' && result.winner === youAre;

  return (
    <div className="chess-app">
      <aside className="chess-side">
        <div className="chess-rival">
          <div className={`chess-bubble ${line ? '' : 'empty'}`} role="status" aria-live="polite">{shown}</div>
          <LeRigbySprite size={mobile ? 84 : 170} talking={!!line && !done} />
          <div className="chess-plate">LE RIGBY</div>
        </div>
        <div className="chess-tray" aria-label="Pieces you have taken">{taken(youAre).map((p, i) => <PieceSprite key={i} piece={p} />)}</div>

        <div className="chess-controls">
          <div className="chess-row" role="group" aria-label="Difficulty">
            {LEVELS.map((l) => (
              <button key={l.id} className="chip" aria-pressed={level === l.id} title={l.hint}
                onClick={() => { setLevel(l.id); if (plies.length) newGame(); }}>{l.label}</button>
            ))}
          </div>
          <div className="chess-row">
            <button className="btn primary" onClick={() => newGame('w')}>New game as White</button>
            <button className="btn" onClick={() => newGame('b')}>as Black</button>
          </div>
          <div className="chess-row">
            <button className="btn" onClick={takeBack} disabled={!plies.length || (thinking && plies.length < 2)}>Take back</button>
            <button className="btn ghost" onClick={resign} disabled={over || !plies.length}>Resign</button>
            {best !== null && <span className="hud small">Best win: {best} moves</span>}
          </div>
        </div>

        <ol className="chess-moves" aria-label="Moves">
          {Array.from({ length: Math.ceil(plies.length / 2) }, (_, i) => (
            <li key={i}><span className="n">{i + 1}.</span><span>{plies[i * 2]?.san}</span><span>{plies[i * 2 + 1]?.san ?? ''}</span></li>
          ))}
        </ol>
      </aside>

      <section className="chess-main">
        <div className={`chess-status ${checkSq >= 0 && !over ? 'warn' : ''}`}>{status}</div>
        <div className="chess-board-wrap">
          <div className="chess-board" role="grid" aria-label={`Chess board, you play ${youAre === 'w' ? 'White' : 'Black'}`}>
            {order.map((sq) => {
              const pc = pos.board[sq];
              const dark = ((sq >> 3) + (sq & 7)) % 2 === 1;
              const cls = ['chess-sq', dark ? 'dark' : 'light', sel === sq ? 'sel' : '', targets.has(sq) ? (pc ? 'hit' : 'dot') : '',
                last && (last.from === sq || last.to === sq) ? 'last' : '', checkSq === sq ? 'check' : ''].join(' ');
              const file = sq & 7, row = sq >> 3;
              const edgeRow = youAre === 'w' ? row === 7 : row === 0, edgeFile = youAre === 'w' ? file === 0 : file === 7;
              return (
                <button key={sq} role="gridcell" className={cls} onClick={() => click(sq)} disabled={!yourTurn && !over}
                  aria-label={`${sqName(sq)}${pc ? `, ${colorOf(pc) === 'w' ? 'white' : 'black'} ${NAMES[typeOf(pc)]}` : ''}${targets.has(sq) ? ', move here' : ''}`}>
                  {pc && <PieceSprite key={`${sq}-${pc}-${plies.length}`} piece={pc} className={last?.to === sq ? 'landed' : ''} />}
                  {edgeRow && <span className="coord f">{'abcdefgh'[file]}</span>}
                  {edgeFile && <span className="coord r">{8 - row}</span>}
                </button>
              );
            })}
          </div>
          {promo && (
            <div className="chess-promo" role="dialog" aria-label="Promote your pawn to">
              <span className="pixel small">Promote to</span>
              <div className="chess-row">
                {promo.map((m) => (
                  <button key={m.promo} className="chess-promo-btn" aria-label={NAMES[typeOf(m.promo!)]}
                    onClick={() => { setPromo(null); setSel(null); commit(pos, m, true); }}><PieceSprite piece={m.promo!} /></button>
                ))}
              </div>
              <button className="btn sm ghost" onClick={() => setPromo(null)}>Cancel</button>
            </div>
          )}
          {over && (
            <div className={`chess-over ${won ? 'won' : ''}`}>
              <strong className="pixel">{won ? 'Victoire!' : result && result.kind !== 'checkmate' ? 'Match nul' : 'Échec et mat'}</strong>
              <span className="small">{status}{won && tookBack ? ' (with take-backs, so no record)' : ''}</span>
              <button className="btn primary" onClick={() => newGame()}>Play again</button>
            </div>
          )}
        </div>
        <div className="chess-tray" aria-label="Pieces Le Rigby has taken">{taken(youAre === 'w' ? 'b' : 'w').map((p, i) => <PieceSprite key={i} piece={p} />)}</div>
      </section>
    </div>
  );
}
