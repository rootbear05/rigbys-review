// Runs Le Rigby's search off the main thread so the board never freezes while he thinks.
import { bestMove, parseFen, type Level } from './engine';

self.onmessage = (e: MessageEvent<{ id: number; fen: string; level: Level }>) => {
  const { id, fen, level } = e.data;
  const m = bestMove(parseFen(fen), level);
  (self as unknown as Worker).postMessage({ id, move: m });
};
