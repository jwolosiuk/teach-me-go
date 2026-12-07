import { describe, expect, it } from 'vitest';
import { createGameSession } from './session';

describe('Atari Go session', () => {
  it('starts with black to play when human is black', () => {
    const s = createGameSession(9, 'B');
    expect(s.state.toPlay).toBe('B');
    expect(s.status.kind).toBe('in-progress');
  });

  it('reports bot turn when human is white', () => {
    const s = createGameSession(9, 'W');
    expect(s.isBotTurn()).toBe(true);
    const bot = s.playBotMove();
    expect(bot).not.toBeNull();
    expect(s.state.toPlay).toBe('W');
  });

  it('reaches a result within a bounded number of plies', () => {
    const s = createGameSession(9, 'B');
    let plies = 0;
    while (s.status.kind === 'in-progress' && plies < 200) {
      let played = false;
      for (let y = 0; y < 9 && !played; y++) {
        for (let x = 0; x < 9 && !played; x++) {
          if (s.state.board.cells[y * 9 + x] === null) {
            const r = s.playHuman({ x, y });
            if (r.ok) played = true;
          }
        }
      }
      if (!played) break;
      if (s.isBotTurn()) s.playBotMove();
      plies += 1;
    }
    expect(plies).toBeLessThan(200);
  });

  describe('human vs human', () => {
    const twoPlayer = () => createGameSession(9, 'B', { level: 0 }, undefined, 'human');

    it('lets both colours be played by clicks and never hands a turn to the bot', () => {
      const s = twoPlayer();
      expect(s.playHuman({ x: 4, y: 4 }).ok).toBe(true);
      expect(s.state.toPlay).toBe('W');
      expect(s.isBotTurn()).toBe(false);
      expect(s.playBotMove()).toBeNull();
      expect(s.playHuman({ x: 3, y: 3 }).ok).toBe(true);
      expect(s.state.toPlay).toBe('B');
    });

    it('awards the win to whichever colour captures', () => {
      const s = twoPlayer();
      // White surrounds the black stone at 1,0 on the edge and captures it.
      for (const p of [
        { x: 1, y: 0 }, // B
        { x: 0, y: 0 }, // W
        { x: 8, y: 8 }, // B
        { x: 2, y: 0 }, // W
        { x: 8, y: 7 }, // B
      ]) {
        expect(s.playHuman(p).ok).toBe(true);
      }
      const r = s.playHuman({ x: 1, y: 1 }); // W captures
      expect(r.ok && r.captured).toBe(true);
      expect(s.status).toMatchObject({ kind: 'won', winner: 'W' });
      expect(s.playHuman({ x: 5, y: 5 }).ok).toBe(false);
    });

    it('undo takes back exactly one move', () => {
      const s = twoPlayer();
      s.playHuman({ x: 4, y: 4 });
      s.playHuman({ x: 3, y: 3 });
      expect(s.undo()).toBe(true);
      expect(s.state.toPlay).toBe('W');
      expect(s.state.board.cells[3 * 9 + 3]).toBeNull();
      expect(s.state.board.cells[4 * 9 + 4]).toBe('B');
      expect(s.undo()).toBe(true);
      expect(s.state.toPlay).toBe('B');
      expect(s.canUndo()).toBe(false);
    });
  });
});
