import { describe, expect, it } from 'vitest';
import { createBoard, set } from './board';
import { scoreArea } from './scoring';

// Black wall on column D (x=3), White wall on column F (x=5), column E is dame.
const walls = () => {
  const b = createBoard(9);
  for (let y = 0; y < 9; y++) {
    set(b, { x: 3, y }, 'B');
    set(b, { x: 5, y }, 'W');
  }
  return b;
};

describe('area scoring', () => {
  it('counts stones plus surrounded points, leaves dame neutral, adds komi', () => {
    const s = scoreArea(walls(), new Set(), 7.5);
    expect(s.black).toEqual({ stones: 9, territory: 27, total: 36 });
    expect(s.white).toEqual({ stones: 9, territory: 27, total: 43.5 });
    expect(s.territory[4]).toBeNull(); // E9 is dame
    expect(s.winner).toBe('W');
    expect(s.margin).toBe(7.5);
  });

  it('an unmarked invader spoils territory; marked dead it counts for the surrounder', () => {
    const b = walls();
    set(b, { x: 1, y: 1 }, 'W');
    const before = scoreArea(b, new Set(), 7.5);
    expect(before.black.territory).toBe(0);
    const after = scoreArea(b, new Set([1 * 9 + 1]), 7.5);
    expect(after.black.territory).toBe(27);
    expect(after.white.stones).toBe(9);
    expect(after.territory[1 * 9 + 1]).toBe('B');
  });

  it('reports a draw only with an integer komi', () => {
    const s = scoreArea(walls(), new Set(), 0);
    expect(s.winner).toBeNull();
  });
});
