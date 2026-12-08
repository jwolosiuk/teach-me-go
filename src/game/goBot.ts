import { groupAt, type Board } from '../engine/board';
import { tryPlace, type GameState } from '../engine/rules';
import { scoreArea } from '../engine/scoring';
import type { Color, Point } from '../engine/types';

/*
 * Bot for full Go (area scoring). Monte Carlo tree search with RAVE: every
 * iteration plays a random game to the end on a fast padded board, and the
 * outcome updates both the tree path and the "all moves as first" statistics
 * of sibling moves, which is what lets it play sensibly with a few thousand
 * playouts. The same playouts give an ownership map, used to decide when to
 * pass and which stones are dead when the game is counted.
 */

const EMPTY = 0;
const BLACK = 1;
const WHITE = 2;
const EDGE = 3;

const toStone = (c: Color): number => (c === 'B' ? BLACK : WHITE);

/** Board with a one-point border of EDGE cells, so neighbours never go out of range. */
class FastBoard {
  readonly n: number;
  readonly w: number;
  readonly cells: Int8Array;
  /** Padded index of every on-board point, in engine order (y * n + x). */
  readonly points: Int32Array;
  ko = -1;
  lastLib = -1;
  lastSize = 0;
  private readonly dirs: Int32Array;
  private readonly diags: Int32Array;
  private readonly mark: Int32Array;
  private readonly stack: Int32Array;
  private gen = 0;

  constructor(n: number) {
    this.n = n;
    const w = n + 2;
    this.w = w;
    this.cells = new Int8Array(w * w).fill(EDGE);
    this.points = new Int32Array(n * n);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const i = (y + 1) * w + x + 1;
        this.cells[i] = EMPTY;
        this.points[y * n + x] = i;
      }
    }
    this.dirs = Int32Array.of(1, -1, w, -w);
    this.diags = Int32Array.of(w + 1, w - 1, -w + 1, -w - 1);
    this.mark = new Int32Array(w * w);
    this.stack = new Int32Array(w * w);
  }

  static fromBoard(board: Board): FastBoard {
    const fb = new FastBoard(board.size);
    board.cells.forEach((c, i) => {
      if (c) fb.cells[fb.points[i]!] = toStone(c);
    });
    return fb;
  }

  copyFrom(o: FastBoard): void {
    this.cells.set(o.cells);
    this.ko = o.ko;
  }

  toPoint(f: number): Point {
    return { x: (f % this.w) - 1, y: ((f / this.w) | 0) - 1 };
  }

  private nextGen(): number {
    this.gen += 1;
    if (this.gen > 0x3fffffff) {
      this.mark.fill(0);
      this.gen = 1;
    }
    return this.gen;
  }

  /**
   * Distinct liberties of the chain at `start`, counted up to `cap` and not
   * counting `except`. Leaves the first liberty found in `lastLib` and, when
   * it walks the whole chain (result < cap), the chain size in `lastSize`.
   */
  libs(start: number, cap: number, except = -1): number {
    const { cells, mark, stack, dirs } = this;
    const color = cells[start];
    const g = this.nextGen();
    let sp = 0;
    let count = 0;
    let size = 0;
    stack[sp++] = start;
    mark[start] = g;
    while (sp > 0) {
      const i = stack[--sp]!;
      size += 1;
      for (let k = 0; k < 4; k++) {
        const j = i + dirs[k]!;
        if (mark[j] === g) continue;
        const c = cells[j];
        if (c === EMPTY) {
          mark[j] = g;
          if (j !== except) {
            if (count === 0) this.lastLib = j;
            count += 1;
            if (count >= cap) return count;
          }
        } else if (c === color) {
          mark[j] = g;
          stack[sp++] = j;
        }
      }
    }
    this.lastSize = size;
    return count;
  }

  private removeChain(start: number): number {
    const { cells, stack, dirs } = this;
    const color = cells[start];
    let sp = 0;
    let count = 0;
    stack[sp++] = start;
    cells[start] = EMPTY;
    while (sp > 0) {
      const i = stack[--sp]!;
      count += 1;
      for (let k = 0; k < 4; k++) {
        const j = i + dirs[k]!;
        if (cells[j] === color) {
          cells[j] = EMPTY;
          stack[sp++] = j;
        }
      }
    }
    return count;
  }

  /** An eye-like point of colour c: filling it is never a sensible move. */
  isEye(p: number, c: number): boolean {
    const { cells, dirs, diags } = this;
    for (let k = 0; k < 4; k++) {
      const v = cells[p + dirs[k]!];
      if (v !== c && v !== EDGE) return false;
    }
    let enemy = 0;
    let edge = 0;
    const opp = 3 - c;
    for (let k = 0; k < 4; k++) {
      const v = cells[p + diags[k]!];
      if (v === EDGE) edge = 1;
      else if (v === opp) enemy += 1;
    }
    return edge ? enemy === 0 : enemy <= 1;
  }

  /** 0 = illegal, 1 = fine, 2 = legal but puts 2+ own stones in atari without capturing. */
  classify(p: number, c: number): 0 | 1 | 2 {
    const { cells, dirs } = this;
    if (cells[p] !== EMPTY || p === this.ko) return 0;
    const opp = 3 - c;
    let free = false;
    let captures = false;
    for (let k = 0; k < 4; k++) {
      const j = p + dirs[k]!;
      const v = cells[j];
      if (v === EMPTY) free = true;
      else if (v === opp) {
        if (this.libs(j, 1, p) === 0) captures = true;
      } else if (v === c) {
        if (this.libs(j, 1, p) >= 1) free = true;
      }
    }
    if (!free && !captures) return 0;
    if (captures) return 1;
    cells[p] = c;
    const l = this.libs(p, 2);
    const size = this.lastSize;
    cells[p] = EMPTY;
    return l < 2 && size >= 2 ? 2 : 1;
  }

  play(p: number, c: number): number {
    const { cells, dirs } = this;
    cells[p] = c;
    const opp = 3 - c;
    let captured = 0;
    let capPt = -1;
    for (let k = 0; k < 4; k++) {
      const j = p + dirs[k]!;
      if (cells[j] === opp && this.libs(j, 1) === 0) {
        captured += this.removeChain(j);
        capPt = j;
      }
    }
    if (captured === 1) {
      let own = 0;
      let empty = 0;
      for (let k = 0; k < 4; k++) {
        const v = cells[p + dirs[k]!];
        if (v === c) own += 1;
        else if (v === EMPTY) empty += 1;
      }
      this.ko = own === 0 && empty === 1 ? capPt : -1;
    } else {
      this.ko = -1;
    }
    return captured;
  }

  pass(): void {
    this.ko = -1;
  }

  /** Answer the previous move: capture it if it is in atari, or run away with a group it put in atari. */
  urgent(last: number, c: number): number {
    const { cells, dirs } = this;
    const opp = 3 - c;
    if (cells[last] === opp && this.libs(last, 2) === 1) {
      const q = this.lastLib;
      if (this.classify(q, c) !== 0) return q;
    }
    for (let k = 0; k < 4; k++) {
      const j = last + dirs[k]!;
      if (cells[j] === c && this.libs(j, 2) === 1) {
        const q = this.lastLib;
        if (this.classify(q, c) === 1) return q;
      }
    }
    return -1;
  }

  /**
   * Black's area minus White's for a finished playout (every empty point is
   * then an eye, so its neighbours tell whose it is). Adds +1/-1 per point
   * to `own` when given.
   */
  areaScore(own: Float64Array | null): number {
    const { cells, dirs, points } = this;
    let s = 0;
    for (let i = 0; i < points.length; i++) {
      const p = points[i]!;
      const v = cells[p];
      let o = 0;
      if (v === BLACK) o = 1;
      else if (v === WHITE) o = -1;
      else {
        let b = false;
        let wh = false;
        for (let k = 0; k < 4; k++) {
          const u = cells[p + dirs[k]!];
          if (u === BLACK) b = true;
          else if (u === WHITE) wh = true;
        }
        o = b && !wh ? 1 : wh && !b ? -1 : 0;
      }
      s += o;
      if (own) own[i]! += o;
    }
    return s;
  }
}

/**
 * Plays random moves (never filling own eyes, avoiding big self-ataris,
 * answering ataris next to the last move) until both sides pass. Appends
 * the moves to seqM/seqC from `len` and returns the new length.
 */
const playout = (
  b: FastBoard,
  toMove: number,
  last: number,
  seqM: Int32Array,
  seqC: Int8Array,
  len: number,
  cand: Int32Array,
): number => {
  let c = toMove;
  let passes = 0;
  const max = b.n * b.n * 2;
  const { cells, points } = b;
  for (let m = 0; m < max && passes < 2; m++) {
    let mv = last >= 0 ? b.urgent(last, c) : -1;
    if (mv < 0) {
      let k = 0;
      for (let i = 0; i < points.length; i++) {
        const p = points[i]!;
        if (cells[p] === EMPTY) cand[k++] = p;
      }
      while (k > 0) {
        const r = (Math.random() * k) | 0;
        const p = cand[r]!;
        if (!b.isEye(p, c) && b.classify(p, c) === 1) {
          mv = p;
          break;
        }
        cand[r] = cand[--k]!;
      }
    }
    if (mv < 0) {
      b.pass();
      passes += 1;
      last = -1;
    } else {
      b.play(mv, c);
      passes = 0;
      last = mv;
      if (len < seqM.length) {
        seqM[len] = mv;
        seqC[len] = c;
        len += 1;
      }
    }
    c = 3 - c;
  }
  return len;
};

type Node = {
  move: number;
  /** Colour that played `move`; wins are counted for this colour. */
  color: number;
  n: number;
  w: number;
  an: number;
  aw: number;
  children: Node[] | null;
};

const RAVE_BIAS = 0.0015;
const EXPLORE = 0.12;
const EXPAND_AFTER = 3;

const select = (node: Node): Node => {
  const children = node.children!;
  const lnN = Math.log(node.n + 1);
  let best = children[0]!;
  let bestV = -Infinity;
  for (const ch of children) {
    let v: number;
    if (ch.n === 0 && ch.an === 0) {
      v = 1.2 + Math.random() * 0.01;
    } else {
      const q = ch.n > 0 ? ch.w / ch.n : 0;
      const aq = ch.an > 0 ? ch.aw / ch.an : 0;
      const beta = ch.an / (ch.an + ch.n + ch.an * ch.n * RAVE_BIAS);
      v = (1 - beta) * q + beta * aq + EXPLORE * Math.sqrt(lnN / (ch.n + 1));
    }
    if (v > bestV) {
      bestV = v;
      best = ch;
    }
  }
  return best;
};

const expand = (node: Node, b: FastBoard, toMove: number): void => {
  const children: Node[] = [];
  for (let i = 0; i < b.points.length; i++) {
    const p = b.points[i]!;
    if (b.cells[p] !== EMPTY || b.isEye(p, toMove)) continue;
    if (b.classify(p, toMove) === 0) continue;
    children.push({ move: p, color: toMove, n: 0, w: 0, an: 0, aw: 0, children: null });
  }
  node.children = children;
};

/** The point (padded index) the simple-ko rule forbids right now, or -1. */
const koPoint = (state: GameState, fb: FastBoard): number => {
  if (state.previousPositionKey === null) return -1;
  for (let i = 0; i < fb.points.length; i++) {
    if (state.board.cells[i] !== null) continue;
    const p = fb.toPoint(fb.points[i]!);
    const r = tryPlace(state, p, state.toPlay);
    if (!r.ok && r.error === 'ko') return fb.points[i]!;
  }
  return -1;
};

/** Stones whose chain the playouts mostly lose count as dead. */
export const deadFromOwnership = (board: Board, ownership: ArrayLike<number>): Set<number> => {
  const size = board.size;
  const dead = new Set<number>();
  const seen = new Uint8Array(size * size);
  for (let i = 0; i < size * size; i++) {
    const c = board.cells[i];
    if (!c || seen[i]) continue;
    const grp = groupAt(board, { x: i % size, y: (i / size) | 0 })!;
    const idx = grp.stones.map((s) => s.y * size + s.x);
    let sum = 0;
    for (const j of idx) {
      seen[j] = 1;
      sum += ownership[j]!;
    }
    const mine = (c === 'B' ? 1 : -1) * (sum / idx.length);
    if (mine < -0.3) for (const j of idx) dead.add(j);
  }
  return dead;
};

/** Ownership (+1 Black … -1 White) per point from plain playouts of the position. */
export const estimateOwnership = (state: GameState, playouts = 400): Float64Array => {
  const root = FastBoard.fromBoard(state.board);
  root.ko = koPoint(state, root);
  const work = new FastBoard(root.n);
  const n2 = root.n * root.n;
  const own = new Float64Array(n2);
  const cand = new Int32Array(n2);
  const seqM = new Int32Array(1);
  const seqC = new Int8Array(1);
  for (let i = 0; i < playouts; i++) {
    work.copyFrom(root);
    playout(work, toStone(state.toPlay), -1, seqM, seqC, 1, cand);
    work.areaScore(own);
  }
  for (let i = 0; i < n2; i++) own[i]! /= playouts;
  return own;
};

/** Dead stones as the bot sees them, to pre-mark when the game is counted. */
export const estimateDead = (state: GameState, playouts = 400): Set<number> =>
  deadFromOwnership(state.board, estimateOwnership(state, playouts));

export type GoBotOptions = {
  timeMs: number;
  maxPlayouts: number;
  komi: number;
  /** The opponent's last action was a pass: passing back would end the game. */
  opponentPassed: boolean;
};

export type GoBotDecision = {
  move: Point | 'pass';
  playouts: number;
  /** Win rate of the chosen move for the bot (0..1). */
  winRate: number;
};

export const chooseGoMove = (state: GameState, opts: GoBotOptions): GoBotDecision => {
  const root = FastBoard.fromBoard(state.board);
  root.ko = koPoint(state, root);
  const n2 = root.n * root.n;
  const me = toStone(state.toPlay);
  const work = new FastBoard(root.n);
  const cand = new Int32Array(n2);
  const seqM = new Int32Array(n2 * 3);
  const seqC = new Int8Array(n2 * 3);
  const stampOf = new Int32Array(root.w * root.w);
  const colorOf = new Int8Array(root.w * root.w);
  const own = new Float64Array(n2);
  const path: Node[] = [];

  const top: Node = { move: -1, color: 3 - me, n: 0, w: 0, an: 0, aw: 0, children: null };
  expand(top, root, me);
  if (top.children!.length === 0) return { move: 'pass', playouts: 0, winRate: 0.5 };

  const deadline = performance.now() + opts.timeMs;
  let playouts = 0;
  while (playouts < opts.maxPlayouts) {
    if ((playouts & 31) === 0 && performance.now() >= deadline) break;
    work.copyFrom(root);
    let node = top;
    path.length = 0;
    path.push(top);
    let toMove = me;
    let len = 0;
    let last = -1;
    for (;;) {
      if (node.children === null) {
        if (node.n < EXPAND_AFTER) break;
        expand(node, work, toMove);
      }
      if (node.children!.length === 0) break;
      const ch = select(node);
      work.play(ch.move, ch.color);
      seqM[len] = ch.move;
      seqC[len] = ch.color;
      len += 1;
      last = ch.move;
      node = ch;
      path.push(ch);
      toMove = 3 - toMove;
    }
    len = playout(work, toMove, last, seqM, seqC, len, cand);
    const winner = work.areaScore(own) - opts.komi > 0 ? BLACK : WHITE;
    playouts += 1;

    // Back up results; AMAF for path[d] uses the moves played after it.
    const stamp = playouts;
    let idx = len - 1;
    for (let d = path.length - 1; d >= 0; d--) {
      while (idx >= d) {
        stampOf[seqM[idx]!] = stamp;
        colorOf[seqM[idx]!] = seqC[idx]!;
        idx -= 1;
      }
      const nd = path[d]!;
      nd.n += 1;
      if (nd.color === winner) nd.w += 1;
      if (nd.children) {
        for (const ch of nd.children) {
          if (stampOf[ch.move] === stamp && colorOf[ch.move] === ch.color) {
            ch.an += 1;
            if (ch.color === winner) ch.aw += 1;
          }
        }
      }
    }
  }

  let best = top.children![0]!;
  for (const ch of top.children!) if (ch.n > best.n) best = ch;
  const winRate = best.n > 0 ? best.w / best.n : 0.5;

  // Pass when it ends a won game, or when nothing on the board is still in
  // question. Both are judged with the OPPONENT to move (as if the bot had
  // passed): the playouts above let the bot move first, so a bot group in
  // atari looks safe there, because the bot always rescues it.
  if (playouts > 0) {
    for (let i = 0; i < n2; i++) own[i]! /= playouts;
    const settled = (o: Float64Array) => o.every((v) => Math.abs(v) >= 0.85);
    if (opts.opponentPassed || settled(own)) {
      const afterPass: GameState = {
        board: state.board,
        toPlay: state.toPlay === 'B' ? 'W' : 'B',
        previousPositionKey: null,
      };
      const ownIfPass = estimateOwnership(afterPass, 300);
      const keepsAll = ownIfPass.every((v, i) => Math.sign(v) === Math.sign(own[i]!));
      if (settled(own) && settled(ownIfPass) && keepsAll) {
        return { move: 'pass', playouts, winRate };
      }
      if (opts.opponentPassed) {
        // The game would end now and be counted with these dead stones.
        const dead = deadFromOwnership(state.board, ownIfPass);
        if (scoreArea(state.board, dead, opts.komi).winner === state.toPlay) {
          return { move: 'pass', playouts, winRate };
        }
      }
    }
  }
  return { move: root.toPoint(best.move), playouts, winRate };
};
