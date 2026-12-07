import { createGameSession, type Opponent } from '../game/session';
import {
  BOT_PRESETS,
  DEFAULT_TIME_MS,
  TIME_MAX_MS,
  TIME_MIN_MS,
  findPreset,
} from '../game/bot';
import {
  getBotPreset,
  getBotTimeMs,
  getOpponent,
  recordGame,
  setBotPreset,
  setBotTimeMs,
  setOpponent,
} from '../storage/progress';
import type { Color, Point } from '../engine/types';
import { createBoardView, type BoardMarker } from './boardView';

export const renderGame = (): HTMLElement => {
  const wrap = document.createElement('div');

  const layout = document.createElement('div');
  layout.className = 'layout';

  const boardWrap = document.createElement('div');
  boardWrap.className = 'board-wrap';

  const panel = document.createElement('div');
  panel.className = 'panel';

  const heading = document.createElement('h2');
  heading.textContent = 'Atari Go (9×9)';
  panel.appendChild(heading);

  const rules = document.createElement('p');
  panel.appendChild(rules);

  const opponentRow = document.createElement('div');
  opponentRow.style.marginBottom = '8px';
  const opponentLabel = document.createElement('label');
  opponentLabel.style.fontSize = '14px';
  opponentLabel.textContent = 'Opponent: ';
  const opponentSelect = document.createElement('select');
  for (const [val, label] of [['bot', 'Bot'], ['human', 'Human (same device)']] as const) {
    const o = document.createElement('option');
    o.value = val;
    o.textContent = label;
    opponentSelect.appendChild(o);
  }
  opponentSelect.value = getOpponent();
  opponentRow.appendChild(opponentLabel);
  opponentRow.appendChild(opponentSelect);
  panel.appendChild(opponentRow);

  const colorRow = document.createElement('div');
  colorRow.style.marginBottom = '8px';
  const colorLabel = document.createElement('label');
  colorLabel.style.fontSize = '14px';
  colorLabel.textContent = 'Play as: ';
  const colorSelect = document.createElement('select');
  for (const [val, label] of [['B', 'Black (first)'], ['W', 'White (second)']] as const) {
    const o = document.createElement('option');
    o.value = val;
    o.textContent = label;
    colorSelect.appendChild(o);
  }
  colorRow.appendChild(colorLabel);
  colorRow.appendChild(colorSelect);
  panel.appendChild(colorRow);

  const levelRow = document.createElement('div');
  levelRow.style.marginBottom = '12px';
  const levelLabel = document.createElement('label');
  levelLabel.style.fontSize = '14px';
  levelLabel.textContent = 'Bot: ';
  const levelSelect = document.createElement('select');
  for (const preset of BOT_PRESETS) {
    const o = document.createElement('option');
    o.value = preset.id;
    o.textContent = preset.label;
    levelSelect.appendChild(o);
  }
  levelSelect.value = getBotPreset();
  levelRow.appendChild(levelLabel);
  levelRow.appendChild(levelSelect);

  const levelDesc = document.createElement('div');
  levelDesc.style.fontSize = '12px';
  levelDesc.style.color = 'var(--muted)';
  levelDesc.style.marginTop = '4px';
  const updateLevelDesc = () => {
    levelDesc.textContent = findPreset(levelSelect.value).description;
  };
  updateLevelDesc();
  levelRow.appendChild(levelDesc);

  panel.appendChild(levelRow);

  const timeRow = document.createElement('div');
  timeRow.style.marginBottom = '12px';
  const timeLabel = document.createElement('label');
  timeLabel.style.fontSize = '14px';
  timeLabel.textContent = 'Max time per move (s): ';
  const timeInput = document.createElement('input');
  timeInput.type = 'number';
  timeInput.min = String(TIME_MIN_MS / 1000);
  timeInput.max = String(TIME_MAX_MS / 1000);
  timeInput.step = '0.5';
  timeInput.style.width = '64px';
  timeInput.value = (getBotTimeMs(DEFAULT_TIME_MS) / 1000).toString();
  timeRow.appendChild(timeLabel);
  timeRow.appendChild(timeInput);
  panel.appendChild(timeRow);

  const status = document.createElement('div');
  status.className = 'feedback info';
  panel.appendChild(status);

  const buttonRow = document.createElement('div');
  buttonRow.className = 'button-row';
  const undoBtn = document.createElement('button');
  undoBtn.className = 'secondary';
  undoBtn.textContent = '↶ Undo';
  undoBtn.disabled = true;
  buttonRow.appendChild(undoBtn);
  const resetBtn = document.createElement('button');
  resetBtn.textContent = 'New game';
  buttonRow.appendChild(resetBtn);
  panel.appendChild(buttonRow);

  const readTimeMs = (): number => {
    const sec = Number(timeInput.value);
    if (!Number.isFinite(sec) || sec <= 0) return DEFAULT_TIME_MS;
    const ms = Math.round(sec * 1000);
    return Math.min(TIME_MAX_MS, Math.max(TIME_MIN_MS, ms));
  };

  const readOpponent = (): Opponent => (opponentSelect.value === 'human' ? 'human' : 'bot');

  // Colour, bot level and time budget only mean something against the bot.
  const syncOpponentUi = () => {
    const vsBot = readOpponent() === 'bot';
    for (const row of [colorRow, levelRow, timeRow]) row.style.display = vsBot ? '' : 'none';
    rules.textContent = vsBot
      ? 'First player to capture any stone wins. Pick a difficulty and play.'
      : 'First player to capture any stone wins. Two players take turns on this board; Black starts.';
  };
  syncOpponentUi();

  let session = createGameSession(
    9,
    'B',
    findPreset(getBotPreset()).config,
    readTimeMs(),
    readOpponent(),
  );
  let recorded = false;
  let lastHuman: Point | null = null;
  let botBusy = false;

  // Run the callback after the browser has painted at least once. Two rAFs
  // guarantee that we land in a frame *after* the latest synchronous render
  // has been committed to the screen.
  const afterPaint = (cb: () => void) => {
    requestAnimationFrame(() => requestAnimationFrame(cb));
  };

  const renderBoard = () => {
    const markers: BoardMarker[] = [];
    if (session.lastMove) markers.push({ kind: 'last-move', point: session.lastMove });
    view.render(session.state.board, markers);
  };

  const triggerBotMove = () => {
    if (!session.isBotTurn()) return;
    botBusy = true;
    updateStatus();
    afterPaint(() => {
      const bot = session.playBotMove();
      const markers: BoardMarker[] = [];
      if (lastHuman) markers.push({ kind: 'last-move', point: lastHuman });
      if (bot) markers.push({ kind: 'last-move', point: bot.move });
      view.render(session.state.board, markers);
      botBusy = false;
      updateStatus();
    });
  };

  const view = createBoardView({
    onClick: (p) => {
      if (botBusy) return;
      if (session.status.kind !== 'in-progress') return;
      if (session.opponent === 'bot' && session.state.toPlay !== session.human) return;
      const r = session.playHuman(p);
      if (!r.ok) return;
      lastHuman = r.humanMove;
      view.render(session.state.board, [{ kind: 'last-move', point: r.humanMove }]);
      updateStatus();
      if (session.status.kind === 'in-progress') {
        triggerBotMove();
      }
    },
    showCoordinates: true,
  });
  boardWrap.appendChild(view.element);

  const updateStatus = () => {
    undoBtn.disabled = botBusy || !session.canUndo();
    const colorName = (c: Color) => (c === 'B' ? 'Black' : 'White');
    if (session.opponent === 'human') {
      // Two-player games are not counted in the won/lost stats vs the bot.
      if (session.status.kind === 'won') {
        status.className = 'feedback good';
        status.textContent = `${colorName(session.status.winner)} wins!`;
      } else {
        status.className = 'feedback info';
        status.textContent = `${colorName(session.state.toPlay)} to play.`;
      }
      return;
    }
    if (session.status.kind === 'won') {
      const won = session.status.winner === session.human;
      status.className = `feedback ${won ? 'good' : 'bad'}`;
      status.textContent = won ? 'You won!' : 'Bot wins. Try again.';
      if (!recorded) {
        recordGame(won);
        recorded = true;
      }
    } else if (botBusy) {
      status.className = 'feedback info';
      status.textContent = 'Bot is thinking...';
    } else {
      const yourTurn = session.state.toPlay === session.human;
      status.className = 'feedback info';
      status.textContent = yourTurn ? 'Your turn.' : 'Bot is thinking...';
    }
  };

  const start = (color: Color, presetId: string) => {
    session = createGameSession(
      9,
      color,
      findPreset(presetId).config,
      readTimeMs(),
      readOpponent(),
    );
    recorded = false;
    lastHuman = null;
    botBusy = false;
    renderBoard();
    updateStatus();
    if (session.isBotTurn()) triggerBotMove();
  };
  start(colorSelect.value as Color, getBotPreset());

  undoBtn.addEventListener('click', () => {
    if (botBusy) return;
    if (!session.undo()) return;
    lastHuman = null;
    renderBoard();
    updateStatus();
  });

  timeInput.addEventListener('change', () => {
    const ms = readTimeMs();
    timeInput.value = (ms / 1000).toString();
    setBotTimeMs(ms);
    start(colorSelect.value as Color, levelSelect.value);
  });

  opponentSelect.addEventListener('change', () => {
    setOpponent(readOpponent());
    syncOpponentUi();
    start(colorSelect.value as Color, levelSelect.value);
  });
  colorSelect.addEventListener('change', () => {
    start(colorSelect.value as Color, levelSelect.value);
  });
  levelSelect.addEventListener('change', () => {
    setBotPreset(levelSelect.value);
    updateLevelDesc();
    start(colorSelect.value as Color, levelSelect.value);
  });
  resetBtn.addEventListener('click', () => {
    start(colorSelect.value as Color, levelSelect.value);
  });

  layout.appendChild(boardWrap);
  layout.appendChild(panel);
  wrap.appendChild(layout);
  return wrap;
};
