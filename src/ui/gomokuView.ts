import { createGomokuSession, GOMOKU_SIZE } from '../game/gomoku';
import { chooseGomokuMove } from '../game/gomokuBot';
import { opposite, type Color } from '../engine/types';
import { createBoardView, type BoardMarker } from './boardView';
import { createOpponentControls } from './opponentControls';

const colorName = (c: Color) => (c === 'B' ? 'Black' : 'White');

// SVG presentation attributes cannot read CSS variables, so a literal colour.
const WIN_RING = '#e5533d';

const LEVEL_DESCRIPTIONS = {
  easy: 'Builds its own lines and only sometimes stops yours (always blocks a five).',
  medium: 'Weighs its threats against yours and blocks open threes.',
  hard: 'Looks three moves ahead and searches for forced wins by fours.',
};

// Run after the browser has painted (so "Bot is thinking..." shows first).
const afterPaint = (cb: () => void) => requestAnimationFrame(() => requestAnimationFrame(cb));

export const renderGomoku = (): HTMLElement => {
  const wrap = document.createElement('div');

  const layout = document.createElement('div');
  layout.className = 'layout';

  const boardWrap = document.createElement('div');
  boardWrap.className = 'board-wrap';

  const panel = document.createElement('div');
  panel.className = 'panel';

  const heading = document.createElement('h2');
  heading.textContent = `Five in a row (${GOMOKU_SIZE}×${GOMOKU_SIZE})`;
  panel.appendChild(heading);

  const rules = document.createElement('p');
  rules.textContent =
    'Black starts. Stones are never captured. The first to get five or more stones in an ' +
    'unbroken line (across, down or diagonal) wins.';
  panel.appendChild(rules);

  const controls = createOpponentControls('gomoku', LEVEL_DESCRIPTIONS, () => newGame());
  panel.appendChild(controls.element);

  const status = document.createElement('div');
  status.className = 'feedback info';
  panel.appendChild(status);

  const buttonRow = document.createElement('div');
  buttonRow.className = 'button-row';
  const undoBtn = document.createElement('button');
  undoBtn.className = 'secondary';
  undoBtn.textContent = '↶ Undo';
  buttonRow.appendChild(undoBtn);
  const newBtn = document.createElement('button');
  newBtn.textContent = 'New game';
  buttonRow.appendChild(newBtn);
  panel.appendChild(buttonRow);

  let settings = controls.read();
  let session = createGomokuSession();
  let botBusy = false;
  // Bumped on every new game so a bot move computed for an old game is dropped.
  let gameId = 0;

  const botColor = (): Color | null => (settings.opponent === 'bot' ? opposite(settings.human) : null);
  const isBotTurn = () =>
    botColor() !== null && session.status.kind === 'playing' && session.toPlay === botColor();

  const render = () => {
    const st = session.status;
    const vsBot = botColor() !== null;
    const markers: BoardMarker[] = [];
    if (st.kind === 'won') {
      for (const p of st.line) markers.push({ kind: 'highlight', point: p, color: WIN_RING });
    } else if (session.lastMove) {
      markers.push({ kind: 'last-move', point: session.lastMove });
    }
    view.render(session.board, markers);
    undoBtn.disabled = botBusy || !session.canUndo();
    if (st.kind === 'won') {
      const won = st.winner === settings.human;
      status.className = vsBot && !won ? 'feedback bad' : 'feedback good';
      status.textContent = vsBot
        ? won
          ? `You win with ${st.line.length} in a row!`
          : `The bot wins with ${st.line.length} in a row.`
        : `${colorName(st.winner)} wins with ${st.line.length} in a row!`;
    } else if (st.kind === 'draw') {
      status.className = 'feedback info';
      status.textContent = 'The board is full: draw.';
    } else {
      status.className = 'feedback info';
      if (botBusy || isBotTurn()) status.textContent = 'Bot is thinking...';
      else status.textContent = vsBot ? `Your turn (${colorName(session.toPlay)}).` : `${colorName(session.toPlay)} to play.`;
    }
  };

  const maybeBotMove = () => {
    if (!isBotTurn() || botBusy) return;
    botBusy = true;
    render();
    const id = gameId;
    afterPaint(() => {
      if (id !== gameId) return;
      session.play(chooseGomokuMove(session.board, session.toPlay, settings.level));
      botBusy = false;
      render();
    });
  };

  const view = createBoardView({
    onClick: (p) => {
      if (botBusy || isBotTurn()) return;
      if (session.play(p)) {
        render();
        maybeBotMove();
      }
    },
    showCoordinates: true,
  });
  boardWrap.appendChild(view.element);

  const newGame = () => {
    gameId += 1;
    settings = controls.read();
    session = createGomokuSession();
    botBusy = false;
    render();
    maybeBotMove();
  };

  undoBtn.addEventListener('click', () => {
    if (botBusy || !session.undo()) return;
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
