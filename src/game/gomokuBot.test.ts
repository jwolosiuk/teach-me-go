import { describe, expect, it } from 'vitest';
import { createBoard, set, type Board } from '../engine/board';
import type { Color } from '../engine/types';
import { createGomokuSession } from './gomoku';
import { chooseGomokuMove, type GomokuBotLevel } from './gomokuBot';

const board = (black: [number, number][], white: [number, number][]): Board => {
  const b = createBoard(15);
  for (const [x, y] of black) set(b, { x, y }, 'B');
  for (const [x, y] of white) set(b, { x, y }, 'W');
  return b;
};

const levels: GomokuBotLevel[] = ['easy', 'medium', 'hard'];

describe('five-in-a-row bot', () => {
  it.each(levels)('%s opens in the centre', (level) => {
    expect(chooseGomokuMove(createBoard(15), 'B', level)).toEqual({ x: 7, y: 7 });
  });

  it.each(levels)('%s completes its own five', (level) => {
    const b = board([[3, 7], [4, 7], [5, 7], [6, 7]], [[3, 8], [4, 8], [5, 8]]);
    const m = chooseGomokuMove(b, 'B', level);
    expect(m.y).toBe(7);
    expect([2, 7]).toContain(m.x);
  });

  it.each(levels)('%s blocks the opponent five', (level) => {
    // White to move; Black threatens H8 (x=7) after D8-G8 with C8 blocked.
    const b = board([[3, 7], [4, 7], [5, 7], [6, 7]], [[2, 7], [9, 9], [10, 10]]);
    expect(chooseGomokuMove(b, 'W', level)).toEqual({ x: 7, y: 7 });
  });

  it.each(['medium', 'hard'] as GomokuBotLevel[])('%s blocks an open three', (level) => {
    // Black has an open three F8-H8; White must stop it from becoming an open four.
    const b = board([[5, 7], [6, 7], [7, 7]], [[6, 6], [7, 8]]);
    const m = chooseGomokuMove(b, 'W', level);
    expect(m.y).toBe(7);
    expect([3, 4, 8, 9]).toContain(m.x);
  });

  it.each(['medium', 'hard'] as GomokuBotLevel[])('%s makes an open four from an open three', (level) => {
    const b = board([[5, 7], [6, 7], [7, 7]], [[1, 1], [1, 3]]);
    const m = chooseGomokuMove(b, 'B', level);
    expect(m.y).toBe(7);
    expect([4, 8]).toContain(m.x);
  });

  it('hard converts two blocked threes into a win against medium defence', () => {
    // Black has two threes, each blocked at one end, sharing no cell: no open
    // threat yet, but fours from both lines chain into a forced win.
    const b = board(
      [[4, 4], [5, 4], [6, 4], [7, 5], [7, 6], [7, 7]],
      [[3, 4], [7, 8], [0, 0], [0, 14], [14, 0], [14, 14]],
    );
    let cur = b;
    let toPlay: Color = 'B';
    for (let i = 0; i < 12; i++) {
      const m = chooseGomokuMove(cur, toPlay, toPlay === 'B' ? 'hard' : 'medium');
      const next = { size: 15, cells: cur.cells.slice() };
      next.cells[m.y * 15 + m.x] = toPlay;
      cur = next;
      const five = [[1, 0], [0, 1], [1, 1], [1, -1]].some(([dx, dy]) => {
        let n = 1;
        for (const sgn of [1, -1]) {
          for (let k = 1; ; k++) {
            const x = m.x + dx! * k * sgn;
            const y = m.y + dy! * k * sgn;
            if (x < 0 || y < 0 || x >= 15 || y >= 15 || cur.cells[y * 15 + x] !== toPlay) break;
            n++;
          }
        }
        return n >= 5;
      });
      if (five) {
        expect(toPlay).toBe('B');
        return;
      }
      toPlay = toPlay === 'B' ? 'W' : 'B';
    }
    throw new Error('Black did not win');
  });

  it('every level plays only empty points over a whole game and someone wins or it draws', () => {
    for (const [bl, wl] of [['easy', 'hard'], ['hard', 'medium']] as [GomokuBotLevel, GomokuBotLevel][]) {
      const s = createGomokuSession();
      let guard = 0;
      while (s.status.kind === 'playing' && guard++ < 225) {
        const m = chooseGomokuMove(s.board, s.toPlay, s.toPlay === 'B' ? bl : wl);
        expect(s.play(m)).toBe(true);
      }
      expect(s.status.kind).not.toBe('playing');
    }
  });
});
