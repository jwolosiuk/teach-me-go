import type { Board } from './board';
import type { Color } from './types';

export type SideScore = { stones: number; territory: number; total: number };

export type AreaScore = {
  black: SideScore;
  /** White's total includes komi. */
  white: SideScore;
  komi: number;
  /**
   * Per point (index y * size + x): whose territory an empty or dead-stone
   * point is, or null when it is neutral (dame) or holds a living stone.
   */
  territory: (Color | null)[];
  /** null only on an exact tie, which a half-point komi rules out. */
  winner: Color | null;
  margin: number;
};

/**
 * Area scoring (Chinese / AGA style): each side gets its living stones plus
 * the empty points that only its own living stones surround. Dead stones are
 * treated as removed, so the points they occupy go to whoever surrounds them.
 */
export const scoreArea = (
  board: Board,
  dead: ReadonlySet<number>,
  komi: number,
): AreaScore => {
  const size = board.size;
  const total = size * size;
  const alive = (i: number): Color | null => {
    const c = board.cells[i] ?? null;
    return c !== null && !dead.has(i) ? c : null;
  };

  let bStones = 0;
  let wStones = 0;
  for (let i = 0; i < total; i++) {
    const a = alive(i);
    if (a === 'B') bStones += 1;
    else if (a === 'W') wStones += 1;
  }

  const territory: (Color | null)[] = new Array(total).fill(null);
  const seen = new Uint8Array(total);
  let bTerr = 0;
  let wTerr = 0;
  for (let start = 0; start < total; start++) {
    if (seen[start] || alive(start) !== null) continue;
    // Flood one region of points that hold no living stone.
    const region: number[] = [];
    const stack = [start];
    seen[start] = 1;
    let touchesB = false;
    let touchesW = false;
    while (stack.length) {
      const i = stack.pop()!;
      region.push(i);
      const x = i % size;
      const y = (i / size) | 0;
      const nbs: number[] = [];
      if (x > 0) nbs.push(i - 1);
      if (x < size - 1) nbs.push(i + 1);
      if (y > 0) nbs.push(i - size);
      if (y < size - 1) nbs.push(i + size);
      for (const n of nbs) {
        const a = alive(n);
        if (a === 'B') touchesB = true;
        else if (a === 'W') touchesW = true;
        else if (!seen[n]) {
          seen[n] = 1;
          stack.push(n);
        }
      }
    }
    const owner: Color | null = touchesB && !touchesW ? 'B' : touchesW && !touchesB ? 'W' : null;
    for (const i of region) territory[i] = owner;
    if (owner === 'B') bTerr += region.length;
    else if (owner === 'W') wTerr += region.length;
  }

  const blackTotal = bStones + bTerr;
  const whiteTotal = wStones + wTerr + komi;
  return {
    black: { stones: bStones, territory: bTerr, total: blackTotal },
    white: { stones: wStones, territory: wTerr, total: whiteTotal },
    komi,
    territory,
    winner: blackTotal > whiteTotal ? 'B' : whiteTotal > blackTotal ? 'W' : null,
    margin: Math.abs(blackTotal - whiteTotal),
  };
};
