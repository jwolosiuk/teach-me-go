import type { Board } from '../engine/board';
import type { Color, Point } from '../engine/types';

/*
 * Bot for five in a row (freestyle: five or more wins). Every candidate point
 * is rated twice: as an attack (what the bot builds by playing there) and as
 * a defence (what the opponent would build there). Threats are read from the
 * 5-cell windows through the point:
 *   five       a window that is all one colour,
 *   four       a window with four stones and one empty cell (that cell then
 *              completes five); two such cells in one line = open four,
 *   open three a line where one more stone makes an open four.
 * Hard also searches for a VCF (victory by continuous fours: a chain of fours,
 * each of which the opponent must block, ending in five or an open four) for
 * itself, and rejects candidates that leave the opponent one.
 */

export type GomokuBotLevel = 'easy' | 'medium' | 'hard';

const EMPTY = 0;
const DX = [1, 0, 1, 1];
const DY = [0, 1, 1, -1];

type Grid = { size: number; cells: Int8Array };

const toGrid = (board: Board): Grid => ({
  size: board.size,
  cells: Int8Array.from(board.cells, (c) => (c === 'B' ? 1 : c === 'W' ? 2 : 0)),
});

/**
 * Scans the five windows through p in direction d (p must already hold
 * `color`). Pushes the cells that would complete five into `comps` and
 * returns [isFive, tupleScore].
 */
const scanDir = (g: Grid, p: number, d: number, color: number, comps: number[]): [boolean, number] => {
  const { size, cells } = g;
  const x0 = p % size;
  const y0 = (p / size) | 0;
  const dx = DX[d]!;
  const dy = DY[d]!;
  let five = false;
  let tuple = 0;
  for (let s = -4; s <= 0; s++) {
    let own = 0;
    let empty = -1;
    let blocked = false;
    for (let k = s; k < s + 5; k++) {
      const x = x0 + dx * k;
      const y = y0 + dy * k;
      if (x < 0 || y < 0 || x >= size || y >= size) {
        blocked = true;
        break;
      }
      const i = y * size + x;
      const c = cells[i];
      if (c === color) own += 1;
      else if (c === EMPTY) empty = i;
      else {
        blocked = true;
        break;
      }
    }
    if (blocked) continue;
    if (own === 5) five = true;
    else if (own === 4 && !comps.includes(empty)) comps.push(empty);
    tuple += TUPLE[own]!;
  }
  return [five, tuple];
};

const TUPLE = [0, 1, 4, 20, 60, 0];

/** Empty cells of the windows through p in direction d that hold exactly three of `color`. */
const threeGaps = (g: Grid, p: number, d: number, color: number, out: number[]): void => {
  const { size, cells } = g;
  const x0 = p % size;
  const y0 = (p / size) | 0;
  for (let s = -4; s <= 0; s++) {
    let own = 0;
    const gaps: number[] = [];
    let blocked = false;
    for (let k = s; k < s + 5; k++) {
      const x = x0 + DX[d]! * k;
      const y = y0 + DY[d]! * k;
      if (x < 0 || y < 0 || x >= size || y >= size) {
        blocked = true;
        break;
      }
      const i = y * size + x;
      const c = cells[i];
      if (c === color) own += 1;
      else if (c === EMPTY) gaps.push(i);
      else {
        blocked = true;
        break;
      }
    }
    if (!blocked && own === 3) for (const i of gaps) if (!out.includes(i)) out.push(i);
  }
};

type Threat = { five: boolean; openFour: number; four: number; openThree: number; tuple: number };

/** What `color` gets by playing the empty point p. */
const analyze = (g: Grid, p: number, color: number): Threat => {
  const t: Threat = { five: false, openFour: 0, four: 0, openThree: 0, tuple: 0 };
  g.cells[p] = color;
  const comps: number[] = [];
  const gaps: number[] = [];
  for (let d = 0; d < 4; d++) {
    comps.length = 0;
    const [five, tuple] = scanDir(g, p, d, color, comps);
    t.tuple += tuple;
    if (five) t.five = true;
    if (comps.length >= 2) t.openFour += 1;
    else if (comps.length === 1) t.four += 1;
    else {
      // Open three: one more stone in this line gives two completion cells.
      gaps.length = 0;
      threeGaps(g, p, d, color, gaps);
      for (const q of gaps) {
        g.cells[q] = color;
        const c2: number[] = [];
        scanDir(g, p, d, color, c2);
        g.cells[q] = EMPTY;
        if (c2.length >= 2) {
          t.openThree += 1;
          break;
        }
      }
    }
  }
  g.cells[p] = EMPTY;
  return t;
};

const attackValue = (t: Threat): number => {
  if (t.five) return 1e9;
  if (t.openFour || t.four >= 2) return 1e7;
  if (t.four && t.openThree) return 5e6;
  if (t.openThree >= 2) return 2e5;
  return t.four * 2500 + t.openThree * 1500 + t.tuple;
};

const defenceValue = (t: Threat): number => {
  if (t.five) return 1e8;
  if (t.openFour || t.four >= 2) return 2e6;
  if (t.four && t.openThree) return 1e6;
  if (t.openThree >= 2) return 1e5;
  return t.four * 1200 + t.openThree * 1000 + t.tuple * 0.8;
};

/** Empty points within two steps of any stone (the centre on an empty board). */
const candidates = (g: Grid): number[] => {
  const { size, cells } = g;
  const near = new Uint8Array(size * size);
  let any = false;
  for (let i = 0; i < size * size; i++) {
    if (cells[i] === EMPTY) continue;
    any = true;
    const x = i % size;
    const y = (i / size) | 0;
    for (let yy = Math.max(0, y - 2); yy <= Math.min(size - 1, y + 2); yy++) {
      for (let xx = Math.max(0, x - 2); xx <= Math.min(size - 1, x + 2); xx++) near[yy * size + xx] = 1;
    }
  }
  const half = (size / 2) | 0;
  if (!any) return [half * size + half];
  const out: number[] = [];
  for (let i = 0; i < size * size; i++) if (near[i] && cells[i] === EMPTY) out.push(i);
  return out;
};

type Scored = { p: number; attack: number; defence: number };

const scoreAll = (g: Grid, me: number): Scored[] =>
  candidates(g).map((p) => ({
    p,
    attack: attackValue(analyze(g, p, me)),
    defence: defenceValue(analyze(g, p, 3 - me)),
  }));

/** A point where `color` makes five right away, or -1. */
const fivePoint = (g: Grid, color: number, cands: number[]): number => {
  const comps: number[] = [];
  for (const p of cands) {
    if (g.cells[p] !== EMPTY) continue;
    g.cells[p] = color;
    let five = false;
    for (let d = 0; d < 4 && !five; d++) five = scanDir(g, p, d, color, comps)[0];
    g.cells[p] = EMPTY;
    if (five) return p;
  }
  return -1;
};

/** Cells that would complete five for `color` after it plays p (p already placed). */
const completions = (g: Grid, p: number, color: number): number[] => {
  const comps: number[] = [];
  for (let d = 0; d < 4; d++) scanDir(g, p, d, color, comps);
  return comps;
};

const emptyCells = (g: Grid): number[] => {
  const out: number[] = [];
  for (let i = 0; i < g.cells.length; i++) if (g.cells[i] === EMPTY) out.push(i);
  return out;
};

/**
 * First move of a VCF for `color` (to move), or -1. `budget.n` caps the
 * number of positions searched so the bot never stalls.
 */
const vcf = (g: Grid, color: number, depth: number, budget: { n: number }): number => {
  if (--budget.n < 0) return -1;
  // Any move that makes four or five lies within two cells of a stone.
  const cells = candidates(g);
  const win = fivePoint(g, color, cells);
  if (win >= 0) return win;
  if (depth <= 0) return -1;
  const opp = 3 - color;
  // A four does not force anything while the opponent can make five first.
  if (fivePoint(g, opp, cells) >= 0) return -1;
  for (const p of cells) {
    g.cells[p] = color;
    const comps = completions(g, p, color);
    let found = false;
    if (comps.length >= 2) found = true;
    else if (comps.length === 1) {
      const q = comps[0]!;
      g.cells[q] = opp;
      // If blocking also makes five for the opponent, this four fails.
      if (!isFiveAt(g, q, opp) && vcf(g, color, depth - 1, budget) >= 0) found = true;
      g.cells[q] = EMPTY;
    }
    g.cells[p] = EMPTY;
    if (found) return p;
    if (budget.n < 0) return -1;
  }
  return -1;
};

/** Whether the stone of `color` at p (already placed) is part of five. */
const isFiveAt = (g: Grid, p: number, color: number): boolean => {
  const comps: number[] = [];
  for (let d = 0; d < 4; d++) if (scanDir(g, p, d, color, comps)[0]) return true;
  return false;
};

const pickBest = (list: Scored[], value: (s: Scored) => number): number => {
  let best = -Infinity;
  let picks: number[] = [];
  for (const s of list) {
    const v = value(s);
    if (v > best) {
      best = v;
      picks = [s.p];
    } else if (v === best) picks.push(s.p);
  }
  return picks[(Math.random() * picks.length) | 0]!;
};

export const chooseGomokuMove = (board: Board, toPlay: Color, level: GomokuBotLevel): Point => {
  const g = toGrid(board);
  const me = toPlay === 'B' ? 1 : 2;
  const opp = 3 - me;
  const toPoint = (i: number): Point => ({ x: i % g.size, y: (i / g.size) | 0 });
  const scored = scoreAll(g, me);
  if (scored.length === 0) return toPoint(emptyCells(g)[0] ?? 0);

  // Every level wins when it can and blocks an immediate five.
  const win = scored.find((s) => s.attack >= 1e9);
  if (win) return toPoint(win.p);
  const block = scored.find((s) => s.defence >= 1e8);
  if (block) return toPoint(block.p);

  if (level === 'easy') {
    // Mostly its own plans; defends weakly and picks among its top few ideas.
    const ranked = [...scored].sort((a, b) => b.attack + 0.35 * b.defence - (a.attack + 0.35 * a.defence));
    const top = ranked.slice(0, 4);
    return toPoint(top[(Math.random() * top.length) | 0]!.p);
  }

  const total = (s: Scored) => s.attack + s.defence;
  if (level === 'medium') return toPoint(pickBest(scored, total));

  // Hard: forced win by fours first.
  const mine = vcf(g, me, 14, { n: 20000 });
  if (mine >= 0) return toPoint(mine);

  // Then a short look-ahead (bot, opponent, bot) over the most promising
  // moves, skipping any that hand the opponent a forced win by fours.
  const ranked = [...scored].sort((a, b) => total(b) - total(a)).slice(0, ROOT_WIDTH);
  let bestP = ranked[0]!.p;
  let bestV = -Infinity;
  for (const s of ranked) {
    g.cells[s.p] = me;
    const v = -negamax(g, opp, LOOKAHEAD - 1, -Infinity, -bestV);
    const refuted = v > bestV && vcf(g, opp, 10, { n: 2000 }) >= 0;
    g.cells[s.p] = EMPTY;
    if (!refuted && v > bestV) {
      bestV = v;
      bestP = s.p;
    }
  }
  return toPoint(bestP);
};

const ROOT_WIDTH = 10;
const WIDTH = 7;
const LOOKAHEAD = 3;
const WIN = 1e12;

const WINDOW_VALUE = [0, 1, 8, 60, 400, 0];

/**
 * Static value for `side` (to move): every 5-cell window that holds stones
 * of only one colour counts for that colour, more the fuller it is; the
 * opponent's windows count a little less because `side` moves first.
 */
const evaluate = (g: Grid, side: number): number => {
  const { size, cells } = g;
  let mine = 0;
  let theirs = 0;
  for (let d = 0; d < 4; d++) {
    const dx = DX[d]!;
    const dy = DY[d]!;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const ex = x + dx * 4;
        const ey = y + dy * 4;
        if (ex < 0 || ex >= size || ey < 0 || ey >= size) continue;
        let a = 0;
        let b = 0;
        for (let k = 0; k < 5; k++) {
          const c = cells[(y + dy * k) * size + x + dx * k];
          if (c === side) a += 1;
          else if (c !== EMPTY) b += 1;
        }
        if (a && !b) mine += WINDOW_VALUE[a]!;
        else if (b && !a) theirs += WINDOW_VALUE[b]!;
      }
    }
  }
  return mine - 0.8 * theirs;
};

/**
 * Value of the position for `side` (to move), searched `depth` plies deep
 * over the WIDTH best-rated moves; decisive threat shapes end the search.
 */
const negamax = (g: Grid, side: number, depth: number, alpha: number, beta: number): number => {
  const scored = scoreAll(g, side);
  if (scored.length === 0) return 0;
  let maxA = 0;
  let maxD = 0;
  let fiveThreats = 0;
  for (const s of scored) {
    if (s.attack > maxA) maxA = s.attack;
    if (s.defence > maxD) maxD = s.defence;
    if (s.defence >= 1e8) fiveThreats += 1;
  }
  if (maxA >= 1e9) return WIN + depth; // five now
  if (fiveThreats >= 2) return -WIN - depth; // cannot block two fives
  // An open four / four-three with nothing to block wins as well.
  if (maxD < 1e8 && maxA >= 5e6) return WIN / 2 + depth;
  if (depth === 0) return evaluate(g, side);
  // Facing a five threat, only the blocking points are worth looking at.
  const forced = maxD >= 1e8 ? scored.filter((s) => s.defence >= 1e8) : scored;
  const moves = [...forced].sort((a, b) => b.attack + b.defence - (a.attack + a.defence)).slice(0, WIDTH);
  let best = -Infinity;
  for (const s of moves) {
    g.cells[s.p] = side;
    const v = -negamax(g, 3 - side, depth - 1, -beta, -alpha);
    g.cells[s.p] = EMPTY;
    if (v > best) best = v;
    if (v > alpha) alpha = v;
    if (alpha >= beta) break;
  }
  return best;
};
