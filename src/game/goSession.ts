import { createBoard, groupAt } from '../engine/board';
import { applyMove, initialState, tryPlace, type GameState, type PlaceError } from '../engine/rules';
import { scoreArea, type AreaScore } from '../engine/scoring';
import { opposite, type Color, type Point } from '../engine/types';

/**
 * A full game of Go for two people at one device. Play goes on until both
 * players pass in a row; then the players mark dead groups (counting) and
 * the game is scored by area with komi for White.
 */
export type GoStatus =
  | { kind: 'playing' }
  | { kind: 'counting' }
  | { kind: 'finished'; score: AreaScore };

export type GoPlayResult = { ok: true; captured: number } | { ok: false; error: PlaceError };

type Snapshot = {
  state: GameState;
  status: GoStatus;
  lastMove: Point | null;
  lastPass: Color | null;
  passes: number;
  captures: Record<Color, number>;
};

export type GoSession = {
  readonly state: GameState;
  readonly status: GoStatus;
  readonly lastMove: Point | null;
  /** Colour that just passed (cleared by the next stone). */
  readonly lastPass: Color | null;
  /** Stones captured BY each colour. */
  readonly captures: Readonly<Record<Color, number>>;
  readonly komi: number;
  /** Indices (y * size + x) of stones marked dead during counting. */
  readonly dead: ReadonlySet<number>;
  play: (p: Point) => GoPlayResult;
  pass: () => boolean;
  toggleDead: (p: Point) => boolean;
  /** Replace the dead marks during counting (e.g. with the bot's estimate). */
  setDead: (indices: Iterable<number>) => boolean;
  score: () => AreaScore;
  finish: () => boolean;
  resume: () => boolean;
  canUndo: () => boolean;
  undo: () => boolean;
};

export const DEFAULT_KOMI = 7.5;

export const createGoSession = (size = 9, komi = DEFAULT_KOMI): GoSession => {
  let state = initialState(createBoard(size), 'B');
  let status: GoStatus = { kind: 'playing' };
  let lastMove: Point | null = null;
  let lastPass: Color | null = null;
  let passes = 0;
  let captures: Record<Color, number> = { B: 0, W: 0 };
  let dead = new Set<number>();
  const history: Snapshot[] = [];

  const snapshot = () =>
    history.push({ state, status, lastMove, lastPass, passes, captures: { ...captures } });

  return {
    get state() {
      return state;
    },
    get status() {
      return status;
    },
    get lastMove() {
      return lastMove;
    },
    get lastPass() {
      return lastPass;
    },
    get captures() {
      return captures;
    },
    komi,
    get dead() {
      return dead;
    },
    play(p) {
      if (status.kind !== 'playing') return { ok: false, error: 'occupied' };
      const check = tryPlace(state, p, state.toPlay);
      if (!check.ok) return { ok: false, error: check.error };
      const r = applyMove(state, p);
      if (!r) return { ok: false, error: 'occupied' };
      snapshot();
      captures = { ...captures, [state.toPlay]: captures[state.toPlay] + r.captured.length };
      state = r.state;
      lastMove = p;
      lastPass = null;
      passes = 0;
      return { ok: true, captured: r.captured.length };
    },
    pass() {
      if (status.kind !== 'playing') return false;
      snapshot();
      lastPass = state.toPlay;
      // A pass lifts the ko ban: the next move may retake.
      state = { board: state.board, toPlay: opposite(state.toPlay), previousPositionKey: null };
      lastMove = null;
      passes += 1;
      if (passes >= 2) {
        status = { kind: 'counting' };
        dead = new Set();
      }
      return true;
    },
    toggleDead(p) {
      if (status.kind !== 'counting') return false;
      const grp = groupAt(state.board, p);
      if (!grp) return false;
      const idx = grp.stones.map((s) => s.y * size + s.x);
      const next = new Set(dead);
      const markDead = !next.has(idx[0]!);
      for (const i of idx) {
        if (markDead) next.add(i);
        else next.delete(i);
      }
      dead = next;
      return true;
    },
    setDead(indices) {
      if (status.kind !== 'counting') return false;
      dead = new Set(indices);
      return true;
    },
    score() {
      return scoreArea(state.board, dead, komi);
    },
    finish() {
      if (status.kind !== 'counting') return false;
      status = { kind: 'finished', score: scoreArea(state.board, dead, komi) };
      return true;
    },
    resume() {
      if (status.kind !== 'counting') return false;
      status = { kind: 'playing' };
      passes = 0;
      lastPass = null;
      dead = new Set();
      return true;
    },
    canUndo() {
      return history.length > 0;
    },
    undo() {
      const prev = history.pop();
      if (!prev) return false;
      ({ state, status, lastMove, lastPass, passes, captures } = prev);
      dead = new Set();
      return true;
    },
  };
};
