import { describe, expect, it } from 'vitest';
import { createBoard, set } from '../engine/board';
import { applyMove, initialState } from '../engine/rules';
import type { Color } from '../engine/types';
import { chooseGoMove, estimateDead } from './goBot';

const fast = { timeMs: 2000, maxPlayouts: 2500, komi: 7.5, opponentPassed: false };

const position = (rows: string[], toPlay: Color) => {
  const b = createBoard(rows.length);
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === 'X') set(b, { x, y }, 'B');
      if (ch === 'O') set(b, { x, y }, 'W');
    }),
  );
  return initialState(b, toPlay);
};

// Black owns columns A-E, White F-J: Black 45 vs White 36 + 7.5 = 43.5.
const split = [
  '....XO...',
  '....XO...',
  '....XO...',
  '....XO...',
  '....XO...',
  '....XO...',
  '....XO...',
  '....XO...',
  '....XO...',
];

describe('Go bot', () => {
  it('plays a legal move on an empty board', () => {
    const s = initialState(createBoard(9), 'B');
    const r = chooseGoMove(s, { ...fast, maxPlayouts: 300 });
    expect(r.move).not.toBe('pass');
    expect(applyMove(s, r.move as { x: number; y: number })).not.toBeNull();
  });

  it('wins a capture race instead of passing', () => {
    // Black fills columns A-D except A9, White fills E-J except J1: each big
    // group has one liberty. Black's only sensible move is capturing at J1;
    // after it every point looks settled for Black, but passing instead would
    // let White capture first.
    const rows = Array.from({ length: 9 }, (_, y) =>
      [...'XXXXOOOOO'].map((ch, x) => ((x === 0 && y === 0) || (x === 8 && y === 8) ? '.' : ch)).join(''),
    );
    const r = chooseGoMove(position(rows, 'B'), fast);
    expect(r.move).toEqual({ x: 8, y: 8 });
  });

  it('passes back when the opponent passed and it is ahead', () => {
    const r = chooseGoMove(position(split, 'B'), { ...fast, opponentPassed: true });
    expect(r.move).toBe('pass');
  });

  it('keeps playing when passing back would lose', () => {
    // Same board, but now White's turn: passing ends the game 43.5 to 45.
    const r = chooseGoMove(position(split, 'W'), { ...fast, opponentPassed: true });
    expect(r.move).not.toBe('pass');
  });

  it('marks a hemmed-in invader as dead, and nothing else', () => {
    const rows = [...split];
    rows[3] = '.X..XO...';
    rows[4] = '.O..XO...';
    rows[5] = '.X..XO...';
    const dead = estimateDead(position(rows, 'B'));
    expect([...dead]).toEqual([4 * 9 + 1]);
  });
});
