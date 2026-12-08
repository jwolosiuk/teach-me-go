import { createGoSession } from '../game/goSession';
import { chooseGoMove, estimateDead } from '../game/goBot';
import type { PlaceError } from '../engine/rules';
import type { AreaScore } from '../engine/scoring';
import { opposite, type Color } from '../engine/types';
import { createBoardView, type BoardMarker } from './boardView';
import { createOpponentControls, type BotLevel } from './opponentControls';

const SIZE = 9;

const colorName = (c: Color) => (c === 'B' ? 'Black' : 'White');

const illegalMessage: Partial<Record<PlaceError, string>> = {
  ko: 'Ko: you cannot retake right away. Play somewhere else first.',
  suicide: 'Suicide: that stone would have no liberties.',
};

/** Bot strength = how many random games it plays out per move, within a time cap. */
const BOT_LEVELS: Record<BotLevel, { maxPlayouts: number; timeMs: number; description: string }> = {
  easy: { maxPlayouts: 400, timeMs: 1000, description: 'Plays quickly from a few hundred simulated games. Makes plenty of mistakes.' },
  medium: { maxPlayouts: 3000, timeMs: 1500, description: 'A few thousand simulated games per move.' },
  hard: { maxPlayouts: Infinity, timeMs: 3000, description: 'Thinks for up to 3 seconds per move.' },
};

const scoreLines = (s: AreaScore): string[] => [
  `Black: ${s.black.stones} stones + ${s.black.territory} territory = ${s.black.total}`,
  `White: ${s.white.stones} stones + ${s.white.territory} territory + ${s.komi} komi = ${s.white.total}`,
];

const resultText = (s: AreaScore): string =>
  s.winner ? `${colorName(s.winner)} wins by ${s.margin}.` : 'Draw.';

// Run after the browser has painted (so "Bot is thinking..." shows first).
const afterPaint = (cb: () => void) => requestAnimationFrame(() => requestAnimationFrame(cb));

export const renderGo = (): HTMLElement => {
  const wrap = document.createElement('div');

  const layout = document.createElement('div');
  layout.className = 'layout';

  const boardWrap = document.createElement('div');
  boardWrap.className = 'board-wrap';

  const panel = document.createElement('div');
  panel.className = 'panel';

  const heading = document.createElement('h2');
  heading.textContent = `Go (${SIZE}×${SIZE})`;
  panel.appendChild(heading);

  const rules = document.createElement('p');
  rules.textContent =
    'Black starts. Surround more of the board than your opponent. When both players pass ' +
    'in a row, mark the dead groups and count: stones on the board plus surrounded empty ' +
    'points, with 7.5 komi for White.';
  panel.appendChild(rules);

  const controls = createOpponentControls(
    'go',
    { easy: BOT_LEVELS.easy.description, medium: BOT_LEVELS.medium.description, hard: BOT_LEVELS.hard.description },
    () => newGame(),
  );
  panel.appendChild(controls.element);

  const status = document.createElement('div');
  status.className = 'feedback info';
  panel.appendChild(status);

  const details = document.createElement('div');
  details.className = 'score-lines';
  panel.appendChild(details);

  const buttonRow = document.createElement('div');
  buttonRow.className = 'button-row';
  const mkButton = (label: string, secondary = false) => {
    const b = document.createElement('button');
    b.textContent = label;
    if (secondary) b.className = 'secondary';
    buttonRow.appendChild(b);
    return b;
  };
  const passBtn = mkButton('Pass', true);
  const doneBtn = mkButton('Done counting');
  const resumeBtn = mkButton('Resume play', true);
  const undoBtn = mkButton('↶ Undo', true);
  const newBtn = mkButton('New game');
  panel.appendChild(buttonRow);

  let settings = controls.read();
  let session = createGoSession(SIZE);
  let notice: string | null = null;
  let botBusy = false;
  // Bumped on every new game so a bot move computed for an old game is dropped.
  let gameId = 0;

  const botColor = (): Color | null => (settings.opponent === 'bot' ? opposite(settings.human) : null);
  const isBotTurn = () =>
    botColor() !== null && session.status.kind === 'playing' && session.state.toPlay === botColor();

  const showLines = (lines: string[]) => {
    details.innerHTML = '';
    for (const line of lines) {
      const d = document.createElement('div');
      d.textContent = line;
      details.appendChild(d);
    }
  };

  const render = () => {
    const st = session.status;
    const vsBot = botColor() !== null;
    const markers: BoardMarker[] = [];
    if (st.kind === 'playing') {
      if (session.lastMove) markers.push({ kind: 'last-move', point: session.lastMove });
    } else {
      const score = st.kind === 'finished' ? st.score : session.score();
      for (const i of session.dead) {
        markers.push({ kind: 'dead', point: { x: i % SIZE, y: (i / SIZE) | 0 } });
      }
      score.territory.forEach((owner, i) => {
        if (owner) markers.push({ kind: 'territory', point: { x: i % SIZE, y: (i / SIZE) | 0 }, color: owner });
      });
    }
    view.render(session.state.board, markers);

    passBtn.style.display = st.kind === 'playing' ? '' : 'none';
    passBtn.disabled = botBusy || isBotTurn();
    doneBtn.style.display = st.kind === 'counting' ? '' : 'none';
    resumeBtn.style.display = st.kind === 'counting' ? '' : 'none';
    undoBtn.disabled = botBusy || !session.canUndo();

    if (st.kind === 'playing') {
      const toPlay = session.state.toPlay;
      status.className = 'feedback info';
      if (notice) {
        status.className = 'feedback bad';
        status.textContent = notice;
      } else if (botBusy || isBotTurn()) {
        status.textContent = 'Bot is thinking...';
      } else if (session.lastPass) {
        const who = vsBot ? (session.lastPass === botColor() ? 'The bot' : 'You') : colorName(session.lastPass);
        const next = vsBot ? 'Your turn' : `${colorName(toPlay)} to play`;
        status.textContent = `${who} passed. ${next} (pass too to end the game).`;
      } else {
        status.textContent = vsBot ? `Your turn (${colorName(toPlay)}).` : `${colorName(toPlay)} to play.`;
      }
      showLines([`Captured so far: Black ${session.captures.B}, White ${session.captures.W}.`]);
    } else if (st.kind === 'counting') {
      const score = session.score();
      status.className = 'feedback info';
      status.textContent = vsBot
        ? 'Both sides passed. Stones the bot thinks are dead are marked; click a group to ' +
          'change it, then press Done counting.'
        : 'Both players passed. Click any dead groups to mark them (click again to undo), ' +
          'then press Done counting.';
      showLines([...scoreLines(score), `Right now: ${resultText(score)}`]);
    } else {
      const won = st.score.winner === settings.human;
      status.className = vsBot && !won ? 'feedback bad' : 'feedback good';
      status.textContent = vsBot
        ? `${resultText(st.score)} ${won ? 'You win!' : 'The bot wins.'}`
        : resultText(st.score);
      showLines(scoreLines(st.score));
    }
  };

  /** Against the bot, the game is counted with the bot's view of dead stones pre-marked. */
  const premarkDead = () => {
    if (botColor() !== null && session.status.kind === 'counting') {
      session.setDead(estimateDead(session.state));
    }
  };

  const maybeBotMove = () => {
    if (!isBotTurn() || botBusy) return;
    botBusy = true;
    render();
    const id = gameId;
    afterPaint(() => {
      if (id !== gameId) return;
      const level = BOT_LEVELS[settings.level];
      const decision = chooseGoMove(session.state, {
        timeMs: level.timeMs,
        maxPlayouts: level.maxPlayouts,
        komi: session.komi,
        opponentPassed: session.lastPass === settings.human,
      });
      if (decision.move === 'pass' || !session.play(decision.move).ok) {
        session.pass();
        premarkDead();
      }
      botBusy = false;
      render();
    });
  };

  const view = createBoardView({
    onClick: (p) => {
      if (botBusy || isBotTurn() || session.status.kind !== 'playing') return;
      const r = session.play(p);
      notice = r.ok ? null : (illegalMessage[r.error] ?? null);
      render();
      maybeBotMove();
    },
    onStoneClick: (p) => {
      if (session.toggleDead(p)) render();
    },
    showCoordinates: true,
  });
  boardWrap.appendChild(view.element);

  const newGame = () => {
    gameId += 1;
    settings = controls.read();
    session = createGoSession(SIZE);
    notice = null;
    botBusy = false;
    render();
    maybeBotMove();
  };

  passBtn.addEventListener('click', () => {
    if (botBusy || isBotTurn()) return;
    notice = null;
    session.pass();
    premarkDead();
    render();
    maybeBotMove();
  });
  doneBtn.addEventListener('click', () => {
    session.finish();
    render();
  });
  resumeBtn.addEventListener('click', () => {
    session.resume();
    render();
    maybeBotMove();
  });
  undoBtn.addEventListener('click', () => {
    if (botBusy) return;
    notice = null;
    session.undo();
    // Against the bot, keep going back until it is the person's move again.
    while (botColor() !== null && session.canUndo() && (isBotTurn() || session.status.kind !== 'playing')) {
      session.undo();
    }
    render();
    maybeBotMove();
  });
  newBtn.addEventListener('click', newGame);

  render();
  maybeBotMove();

  layout.appendChild(boardWrap);
  layout.appendChild(panel);
  wrap.appendChild(layout);
  return wrap;
};
