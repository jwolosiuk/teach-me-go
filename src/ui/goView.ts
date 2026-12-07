import { createGoSession } from '../game/goSession';
import type { PlaceError } from '../engine/rules';
import type { AreaScore } from '../engine/scoring';
import type { Color } from '../engine/types';
import { createBoardView, type BoardMarker } from './boardView';

const SIZE = 9;

const colorName = (c: Color) => (c === 'B' ? 'Black' : 'White');

const illegalMessage: Partial<Record<PlaceError, string>> = {
  ko: 'Ko: you cannot retake right away. Play somewhere else first.',
  suicide: 'Suicide: that stone would have no liberties.',
};

const scoreLines = (s: AreaScore): string[] => [
  `Black: ${s.black.stones} stones + ${s.black.territory} territory = ${s.black.total}`,
  `White: ${s.white.stones} stones + ${s.white.territory} territory + ${s.komi} komi = ${s.white.total}`,
];

const resultText = (s: AreaScore): string =>
  s.winner ? `${colorName(s.winner)} wins by ${s.margin}.` : 'Draw.';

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
    'Two players take turns on this board; Black starts. Surround more of the board than your ' +
    'opponent. When both players pass in a row, mark the dead groups and count: ' +
    'stones on the board plus surrounded empty points, with 7.5 komi for White.';
  panel.appendChild(rules);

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

  let session = createGoSession(SIZE);
  // A one-off message (illegal move) shown until the next action.
  let notice: string | null = null;

  const render = () => {
    const st = session.status;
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
    doneBtn.style.display = st.kind === 'counting' ? '' : 'none';
    resumeBtn.style.display = st.kind === 'counting' ? '' : 'none';
    undoBtn.disabled = !session.canUndo();

    const caps = `Captured so far: Black ${session.captures.B}, White ${session.captures.W}.`;
    if (st.kind === 'playing') {
      const toPlay = colorName(session.state.toPlay);
      if (notice) {
        status.className = 'feedback bad';
        status.textContent = notice;
      } else if (session.lastPass) {
        status.className = 'feedback info';
        status.textContent =
          `${colorName(session.lastPass)} passed. ${toPlay} to play (pass too to end the game).`;
      } else {
        status.className = 'feedback info';
        status.textContent = `${toPlay} to play.`;
      }
      details.textContent = caps;
    } else if (st.kind === 'counting') {
      const score = session.score();
      status.className = 'feedback info';
      status.textContent =
        'Both players passed. Click any dead groups to mark them (click again to undo), ' +
        'then press Done counting.';
      details.innerHTML = '';
      for (const line of [...scoreLines(score), `Right now: ${resultText(score)}`]) {
        const d = document.createElement('div');
        d.textContent = line;
        details.appendChild(d);
      }
    } else {
      status.className = 'feedback good';
      status.textContent = resultText(st.score);
      details.innerHTML = '';
      for (const line of scoreLines(st.score)) {
        const d = document.createElement('div');
        d.textContent = line;
        details.appendChild(d);
      }
    }
  };

  const view = createBoardView({
    onClick: (p) => {
      if (session.status.kind !== 'playing') return;
      const r = session.play(p);
      notice = r.ok ? null : (illegalMessage[r.error] ?? null);
      render();
    },
    onStoneClick: (p) => {
      if (session.toggleDead(p)) render();
    },
    showCoordinates: true,
  });
  boardWrap.appendChild(view.element);

  passBtn.addEventListener('click', () => {
    notice = null;
    session.pass();
    render();
  });
  doneBtn.addEventListener('click', () => {
    session.finish();
    render();
  });
  resumeBtn.addEventListener('click', () => {
    session.resume();
    render();
  });
  undoBtn.addEventListener('click', () => {
    notice = null;
    session.undo();
    render();
  });
  newBtn.addEventListener('click', () => {
    notice = null;
    session = createGoSession(SIZE);
    render();
  });

  render();

  layout.appendChild(boardWrap);
  layout.appendChild(panel);
  wrap.appendChild(layout);
  return wrap;
};
