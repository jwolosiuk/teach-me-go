import { describe, expect, it } from 'vitest';
import { createGomokuSession, winningLine } from './gomoku';
import { createBoard } from '../engine/board';

const at = (x: number, y: number) => ({ x, y });

/** Play black's points interleaved with white's (white plays far away by default). */
const playOut = (black: [number, number][], white?: [number, number][]) => {
  const s = createGomokuSession();
  // Default white replies sit two apart on the bottom edge, so they never make five.
  const w = white ?? black.map((_, i) => [i * 2, 14] as [number, number]);
  black.forEach(([x, y], i) => {
    s.play(at(x, y));
    if (s.status.kind === 'playing' && w[i]) s.play(at(w[i]![0], w[i]![1]));
  });
  return s;
};

describe('five in a row', () => {
  it('starts with Black and alternates', () => {
    const s = createGomokuSession();
    expect(s.toPlay).toBe('B');
    expect(s.play(at(7, 7))).toBe(true);
    expect(s.toPlay).toBe('W');
    expect(s.play(at(7, 7))).toBe(false);
  });

  it.each([
    ['across', [[3, 7], [4, 7], [5, 7], [6, 7], [7, 7]]],
    ['down', [[7, 3], [7, 4], [7, 5], [7, 6], [7, 7]]],
    ['diagonal', [[3, 3], [4, 4], [5, 5], [6, 6], [7, 7]]],
    ['anti-diagonal', [[7, 3], [6, 4], [5, 5], [4, 6], [3, 7]]],
  ] as [string, [number, number][]][])('wins with five %s', (_name, pts) => {
    const s = playOut(pts);
    expect(s.status).toMatchObject({ kind: 'won', winner: 'B' });
    if (s.status.kind === 'won') expect(s.status.line).toHaveLength(5);
  });

  it('four in a row is not a win', () => {
    const s = playOut([[3, 7], [4, 7], [5, 7], [6, 7]]);
    expect(s.status.kind).toBe('playing');
  });

  it('a line broken by the opponent does not count', () => {
    const s = playOut(
      [[3, 7], [4, 7], [6, 7], [7, 7], [8, 7]],
      [[5, 7], [0, 0], [0, 1], [0, 2]],
    );
    expect(s.status.kind).toBe('playing');
  });

  it('an overline (six) also wins, and the stone filling the gap is what completes it', () => {
    const s = playOut([[3, 7], [4, 7], [5, 7], [7, 7], [8, 7], [6, 7]]);
    expect(s.status).toMatchObject({ kind: 'won', winner: 'B' });
    if (s.status.kind === 'won') expect(s.status.line).toHaveLength(6);
  });

  it('white can win too, and no move is accepted after the win', () => {
    const s = playOut([[0, 0], [0, 2], [0, 4], [0, 6], [0, 8]], [[5, 5], [6, 5], [7, 5], [8, 5], [9, 5]]);
    expect(s.status).toMatchObject({ kind: 'won', winner: 'W' });
    expect(s.play(at(1, 1))).toBe(false);
  });

  it('undo after a win returns to play', () => {
    const s = playOut([[3, 7], [4, 7], [5, 7], [6, 7], [7, 7]]);
    expect(s.undo()).toBe(true);
    expect(s.status.kind).toBe('playing');
    expect(s.toPlay).toBe('B');
    expect(s.board.cells[7 * 15 + 7]).toBeNull();
  });

  it('a full board without five is a draw', () => {
    // 3x3 board can never hold five in a row.
    const s = createGomokuSession(3);
    for (let i = 0; i < 9; i++) s.play(at(i % 3, (i / 3) | 0));
    expect(s.status.kind).toBe('draw');
  });

  it('winningLine ignores empty points', () => {
    expect(winningLine(createBoard(15), at(0, 0))).toBeNull();
  });
});
