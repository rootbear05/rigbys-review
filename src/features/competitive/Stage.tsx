// The Quiz Arena game-show stage: curtains, spotlights, a marquee sign with chase lights, and a podium for
// every contestant. CPU Rigbys stand behind their podiums and talk; real players get a coloured token.
// Podiums keep their places all game (no reshuffling), and the one whose turn it is lights up.
import type { CSSProperties, ReactNode } from 'react';
import { rivalById, RivalAvatar, rivalExpression, type RivalEvent } from './rivals';
import { STAGE_TILES, beamTile } from './stageArt';
import { StageHost } from './HostRigby';
import './stage.css';

const TILE_VARS = {
  '--t-valance': STAGE_TILES.valance, '--t-curtain': STAGE_TILES.curtain, '--t-tie': STAGE_TILES.tie,
  '--t-floor': STAGE_TILES.floor, '--t-bulbs': STAGE_TILES.bulbs, '--t-dither': STAGE_TILES.dither,
  '--t-crown': STAGE_TILES.crown, '--t-beam': beamTile(), '--t-spot': beamTile(22, 64, true),
} as CSSProperties;

export interface StagePlayer { id: number; name: string; kind: 'human' | 'cpu'; rival?: string; score: number; correct: number; out: boolean }
export interface StageResult { correct: boolean; points: number }

const HUMAN_COLORS = ['#f2a65a', '#6fc3b2', '#e86f6f', '#f0d264', '#8fb4ff', '#c99bea'];

export function playerColor(p: StagePlayer, humanIndex: number) {
  return p.rival !== undefined ? rivalById(p.rival).color : HUMAN_COLORS[humanIndex % HUMAN_COLORS.length];
}

export function ArenaStage({ title, players, activeId, results, talk, winnerId, host, children }: {
  title: string;
  players: StagePlayer[];
  /** whose turn it is (spotlight) */
  activeId?: number | null;
  /** shown on each podium's lamp after a question */
  results?: Record<number, StageResult | undefined>;
  talk: Record<number, { ev: RivalEvent; line: string } | undefined>;
  winnerId?: number | null;
  /** what the host Rigby is saying (omit to leave him off the stage) */
  host?: string;
  children?: ReactNode;
}) {
  const talkers = Object.keys(talk).map(Number);
  let humanIdx = 0;
  const many = players.length > 6;
  return (
    <div className={`arena-stage ${many ? 'many' : ''}`} style={TILE_VARS}>
      <div className="stage-backdrop" aria-hidden>
        <span className="stage-beam b1" /><span className="stage-beam b2" /><span className="stage-beam b3" />
        <span className="stage-curtain left"><span className="stage-tie" /></span><span className="stage-curtain right"><span className="stage-tie" /></span>
        <span className="stage-valance" />
      </div>
      <div className="stage-sign" role="heading" aria-level={2}>
        <span className="stage-bulbs top" aria-hidden /><span className="stage-bulbs bottom" aria-hidden />
        <span className="stage-sign-text">{title}</span>
      </div>
      <div className="stage-podiums">
        {host !== undefined && <StageHost line={host} size={many ? 80 : 120} />}
        {players.map((p) => {
          const color = playerColor(p, p.kind === 'human' ? humanIdx++ : 0);
          const res = results?.[p.id];
          const active = activeId === p.id;
          const winner = winnerId === p.id;
          const t = talk[p.id];
          return (
            <div key={p.id} className={`podium-slot ${active ? 'active' : ''} ${p.out ? 'out' : ''} ${winner ? 'winner' : ''}`} style={{ '--pc': color } as CSSProperties}>
              {(active || winner) && <span className="podium-spot" aria-hidden />}
              <div className="podium-contestant">
                {/* the wearer box hugs the Rigby (or the player's letter tile), so the crown sits on their head */}
                <span className="podium-wearer">
                  {winner && <span className="podium-crown" aria-hidden />}
                  {p.rival !== undefined
                    ? <RivalAvatar rival={rivalById(p.rival)} line={t?.line} expression={t ? rivalExpression(t.ev) : 'neutral'} delay={Math.max(0, talkers.indexOf(p.id)) * 1300} size={many ? 64 : 80} pixel />
                    : <span className="podium-token" aria-hidden>{p.name.trim().charAt(0).toUpperCase() || '?'}</span>}
                </span>
              </div>
              <div className="podium" aria-label={`${p.name}${p.kind === 'cpu' ? ' (computer)' : ''}: ${p.score} points, ${p.correct} correct${p.out ? ', eliminated' : ''}`}>
                <div className="podium-top">
                  <span className={`podium-lamp ${res ? (res.correct ? 'ok' : 'bad') : ''}`} aria-hidden>{res ? (res.correct ? '✔' : '✘') : ''}</span>
                </div>
                <div className="podium-face">
                  <span className="podium-name">{p.name}</span>
                  <span className="podium-score lcd">{p.score}</span>
                  <span className="podium-meta">
                    {p.kind === 'cpu' ? 'CPU' : 'PLAYER'} · {p.correct} ✔
                  </span>
                  {res?.correct && <span className="podium-gain">+{res.points}</span>}
                  {p.out && <span className="podium-out">OUT</span>}
                </div>
                <div className="podium-base" />
              </div>
            </div>
          );
        })}
      </div>
      <div className="stage-floor" aria-hidden />
      {children && <div className="stage-screen">{children}</div>}
    </div>
  );
}
