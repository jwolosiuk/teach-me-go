import { createGomokuSession, GOMOKU_SIZE } from '../game/gomoku';
import type { Color } from '../engine/types';
import { createBoardView, type BoardMarker } from './boardView';

const colorName = (c: Color) => (c === 'B' ? 'Black' : 'White');

// SVG presentation attributes cannot read CSS variables, so a literal colour.
const WIN_RING = '#e5533d';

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
    'Two players take turns on this board; Black starts. Stones are never captured. ' +
    'The first to get five or more stones in an unbroken line (across, down or diagonal) wins.';
  panel.appendChild(rules);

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

  let session = createGomokuSession();

  const render = () => {
    const st = session.status;
    const markers: BoardMarker[] = [];
    if (st.kind === 'won') {
      for (const p of st.line) markers.push({ kind: 'highlight', point: p, color: WIN_RING });
    } else if (session.lastMove) {
      markers.push({ kind: 'last-move', point: session.lastMove });
    }
    view.render(session.board, markers);
    undoBtn.disabled = !session.canUndo();
    if (st.kind === 'won') {
      status.className = 'feedback good';
      status.textContent = `${colorName(st.winner)} wins with ${st.line.length} in a row!`;
    } else if (st.kind === 'draw') {
      status.className = 'feedback info';
      status.textContent = 'The board is full: draw.';
    } else {
      status.className = 'feedback info';
      status.textContent = `${colorName(session.toPlay)} to play.`;
    }
  };

  const view = createBoardView({
    onClick: (p) => {
      if (session.play(p)) render();
    },
    showCoordinates: true,
  });
  boardWrap.appendChild(view.element);

  undoBtn.addEventListener('click', () => {
    if (session.undo()) render();
  });
  newBtn.addEventListener('click', () => {
    session = createGomokuSession();
    render();
  });

  render();

  layout.appendChild(boardWrap);
  layout.appendChild(panel);
  wrap.appendChild(layout);
  return wrap;
};
