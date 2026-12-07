import { describe, expect, it } from 'vitest';
import { createGoSession } from './goSession';

const at = (x: number, y: number) => ({ x, y });

describe('Go session (two players)', () => {
  it('starts with Black and alternates colours', () => {
    const s = createGoSession(9);
    expect(s.state.toPlay).toBe('B');
    expect(s.play(at(4, 4)).ok).toBe(true);
    expect(s.state.toPlay).toBe('W');
    expect(s.play(at(4, 4))).toEqual({ ok: false, error: 'occupied' });
  });

  it('forbids an immediate ko recapture, allows it after a move elsewhere, counts captures', () => {
    const s = createGoSession(9);
    // B: B9 A8 B7, W: C9 D8 C7 B8, then B C8 takes the ko.
    for (const p of [at(1, 0), at(2, 0), at(0, 1), at(3, 1), at(1, 2), at(2, 2), at(8, 8), at(1, 1)]) {
      expect(s.play(p).ok).toBe(true);
    }
    const take = s.play(at(2, 1));
    expect(take).toEqual({ ok: true, captured: 1 });
    expect(s.captures).toEqual({ B: 1, W: 0 });
    expect(s.play(at(1, 1))).toEqual({ ok: false, error: 'ko' });
    expect(s.state.toPlay).toBe('W');
    expect(s.play(at(8, 0)).ok).toBe(true); // W ko threat elsewhere
    expect(s.play(at(8, 1)).ok).toBe(true); // B answers
    expect(s.play(at(1, 1))).toEqual({ ok: true, captured: 1 }); // W retakes
    expect(s.captures).toEqual({ B: 1, W: 1 });
    expect(s.undo()).toBe(true);
    expect(s.captures).toEqual({ B: 1, W: 0 });
  });

  it('two passes in a row start counting; a stone in between resets the count', () => {
    const s = createGoSession(9);
    s.play(at(4, 4));
    expect(s.pass()).toBe(true); // W
    expect(s.lastPass).toBe('W');
    s.play(at(3, 3)); // B
    expect(s.pass()).toBe(true); // W
    expect(s.status.kind).toBe('playing');
    expect(s.pass()).toBe(true); // B
    expect(s.status.kind).toBe('counting');
    expect(s.play(at(0, 0)).ok).toBe(false);
  });

  it('marks whole groups dead, scores, and finishes', () => {
    const s = createGoSession(9);
    s.play(at(4, 4));
    s.play(at(0, 0)); // W, will be marked dead
    s.play(at(4, 5));
    s.pass();
    s.pass();
    expect(s.status.kind).toBe('counting');
    // Unmarked, the white stone shares the board with black: no territory for anyone.
    expect(s.score().black.territory).toBe(0);
    expect(s.toggleDead(at(0, 0))).toBe(true);
    expect(s.dead.has(0)).toBe(true);
    const score = s.score();
    expect(score.black).toEqual({ stones: 2, territory: 79, total: 81 });
    expect(score.winner).toBe('B');
    // Toggling a two-stone group marks both stones.
    s.toggleDead(at(4, 4));
    expect(s.dead.has(4 * 9 + 4) && s.dead.has(5 * 9 + 4)).toBe(true);
    s.toggleDead(at(4, 5));
    expect(s.dead.has(4 * 9 + 4)).toBe(false);
    expect(s.finish()).toBe(true);
    expect(s.status).toMatchObject({ kind: 'finished', score: { winner: 'B', margin: 81 - 7.5 } });
  });

  it('resume returns to play with the dead marks cleared', () => {
    const s = createGoSession(9);
    s.play(at(4, 4));
    s.pass();
    s.pass();
    s.toggleDead(at(4, 4));
    expect(s.resume()).toBe(true);
    expect(s.status.kind).toBe('playing');
    expect(s.dead.size).toBe(0);
    expect(s.lastPass).toBeNull();
    // One pass after resuming must not end the game again.
    s.pass();
    expect(s.status.kind).toBe('playing');
  });
});
