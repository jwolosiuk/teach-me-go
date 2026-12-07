import { cloneBoard, createBoard, type Board } from '../engine/board';
import { opposite, type Color, type Point } from '../engine/types';

/**
 * Five in a row (freestyle gomoku) for two people at one device: stones are
 * never captured, and the first player with five or more of their stones in
 * an unbroken horizontal, vertical or diagonal line wins.
 */
export type GomokuStatus =
  | { kind: 'playing' }
  | { kind: 'won'; winner: Color; line: Point[] }
  | { kind: 'draw' };

const DIRECTIONS: [number, number][] = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

/** The longest run of p's colour through p, if it reaches `length`. */
export const winningLine = (board: Board, p: Point, length = 5): Point[] | null => {
  const color = board.cells[p.y * board.size + p.x];
  if (!color) return null;
  const at = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < board.size && y < board.size ? board.cells[y * board.size + x] : null;
  let best: Point[] | null = null;
  for (const [dx, dy] of DIRECTIONS) {
    const line: Point[] = [p];
    for (let k = 1; at(p.x + dx * k, p.y + dy * k) === color; k++) {
      line.push({ x: p.x + dx * k, y: p.y + dy * k });
    }
    for (let k = 1; at(p.x - dx * k, p.y - dy * k) === color; k++) {
      line.unshift({ x: p.x - dx * k, y: p.y - dy * k });
    }
    if (line.length >= length && (!best || line.length > best.length)) best = line;
  }
  return best;
};

type Snapshot = { board: Board; toPlay: Color; status: GomokuStatus; lastMove: Point | null };

export type GomokuSession = {
  readonly board: Board;
  readonly toPlay: Color;
  readonly status: GomokuStatus;
  readonly lastMove: Point | null;
  play: (p: Point) => boolean;
  canUndo: () => boolean;
  undo: () => boolean;
};

export const GOMOKU_SIZE = 15;

export const createGomokuSession = (size = GOMOKU_SIZE, length = 5): GomokuSession => {
  let board = createBoard(size);
  let toPlay: Color = 'B';
  let status: GomokuStatus = { kind: 'playing' };
  let lastMove: Point | null = null;
  const history: Snapshot[] = [];

  return {
    get board() {
      return board;
    },
    get toPlay() {
      return toPlay;
    },
    get status() {
      return status;
    },
    get lastMove() {
      return lastMove;
    },
    play(p) {
      if (status.kind !== 'playing') return false;
      if (p.x < 0 || p.y < 0 || p.x >= size || p.y >= size) return false;
      if (board.cells[p.y * size + p.x] !== null) return false;
      history.push({ board, toPlay, status, lastMove });
      board = cloneBoard(board);
      board.cells[p.y * size + p.x] = toPlay;
      lastMove = p;
      const line = winningLine(board, p, length);
      if (line) status = { kind: 'won', winner: toPlay, line };
      else if (board.cells.every((c) => c !== null)) status = { kind: 'draw' };
      toPlay = opposite(toPlay);
      return true;
    },
    canUndo() {
      return history.length > 0;
    },
    undo() {
      const prev = history.pop();
      if (!prev) return false;
      ({ board, toPlay, status, lastMove } = prev);
      return true;
    },
  };
};
