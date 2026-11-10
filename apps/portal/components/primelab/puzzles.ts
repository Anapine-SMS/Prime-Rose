export type Cell = readonly [row: number, column: number];

export function randomIndex(length: number) {
  return Math.floor(Math.random() * length);
}

export const BLOCK_SHAPES: readonly (readonly Cell[])[] = [
  [[0, 0]],
  [[0, 0], [0, 1]], [[0, 0], [1, 0]],
  [[0, 0], [0, 1], [0, 2]], [[0, 0], [1, 0], [2, 0]],
  [[0, 0], [0, 1], [0, 2], [0, 3]], [[0, 0], [1, 0], [2, 0], [3, 0]],
  [[0, 0], [0, 1], [1, 0], [1, 1]],
  [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]],
  [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]],
  [[0, 0], [1, 0], [1, 1]], [[0, 1], [1, 0], [1, 1]],
  [[0, 0], [0, 1], [0, 2], [1, 1]],
  [[0, 0], [0, 1], [1, 1], [1, 2]],
  [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2]],
];

export function canPlace(board: readonly number[], shape: readonly Cell[], row: number, column: number) {
  return shape.every(([dr, dc]) => row + dr < 8 && column + dc < 8 && !board[(row + dr) * 8 + column + dc]);
}

export function placeBlock(board: readonly number[], shape: readonly Cell[], row: number, column: number, color: number) {
  const next = [...board];
  for (const [dr, dc] of shape) next[(row + dr) * 8 + column + dc] = color;
  const fullRows = Array.from({ length: 8 }, (_, r) => next.slice(r * 8, r * 8 + 8).every(Boolean));
  const fullColumns = Array.from({ length: 8 }, (_, c) => fullRows.every((_, r) => next[r * 8 + c]));
  const cleared = fullRows.filter(Boolean).length + fullColumns.filter(Boolean).length;
  return { board: next.map((value, i) => fullRows[Math.floor(i / 8)] || fullColumns[i % 8] ? 0 : value), cleared };
}

export const SLIDE_WIDTH = 8;
export const SLIDE_HEIGHT = 10;
export type Bar = { id: number; row: number; column: number; length: number; color: number };

function canMoveBar(bars: readonly Bar[], bar: Bar, row: number, column: number) {
  return row < SLIDE_HEIGHT && column >= 0 && column + bar.length <= SLIDE_WIDTH &&
    !bars.some((other) => other.id !== bar.id && other.row === row &&
      other.column < column + bar.length && other.column + other.length > column);
}

export function slideOffset(bars: readonly Bar[], bar: Bar, offset: number) {
  const direction = Math.sign(offset);
  let column = bar.column;
  for (let step = 0; step < Math.abs(offset); step++) {
    if (!canMoveBar(bars, bar, bar.row, column + direction)) break;
    column += direction;
  }
  return column - bar.column;
}

export function slideTurn(bars: readonly Bar[], barId: number, offset: number, upcoming: readonly Bar[]) {
  const bar = bars.find((item) => item.id === barId);
  if (!bar) return null;
  const displacement = slideOffset(bars, bar, offset);
  if (!displacement) return null;
  const column = bar.column + displacement;

  let next = bars.map((item) => item.id === bar.id ? { ...item, column } : { ...item });
  let cleared = 0;
  function settle() {
    for (;;) {
      next.sort((left, right) => right.row - left.row);
      for (const item of next) {
        while (canMoveBar(next, item, item.row + 1, item.column)) item.row++;
      }
      const fullRows = Array.from({ length: SLIDE_HEIGHT }, (_, row) => next
        .filter((item) => item.row === row).reduce((sum, item) => sum + item.length, 0) === SLIDE_WIDTH);
      if (!fullRows.some(Boolean)) break;
      cleared += fullRows.filter(Boolean).length;
      next = next.filter((item) => !fullRows[item.row]);
    }
  }

  settle();
  if (next.some((item) => item.row === 0)) return { bars: next, cleared, over: true };
  next = [...next.map((item) => ({ ...item, row: item.row - 1 })), ...upcoming.map((item) => ({ ...item }))];
  settle();
  return { bars: next, cleared, over: next.some((item) => item.row === 0) };
}

export function pourWater(tubes: readonly (readonly number[])[], from: number, to: number, capacity: number) {
  if (from === to) return null;
  const source = tubes[from]!;
  const target = tubes[to]!;
  const color = source.at(-1);
  if (color === undefined || target.length === capacity || (target.length && target.at(-1) !== color)) return null;
  let amount = 0;
  while (amount < capacity - target.length && source[source.length - 1 - amount] === color) amount++;
  return tubes.map((tube, index) => index === from ? tube.slice(0, -amount) : index === to ? [...tube, ...source.slice(-amount)] : [...tube]);
}

export function waterSolved(tubes: readonly (readonly number[])[], capacity: number) {
  return tubes.every((tube) => !tube.length || (tube.length === capacity && tube.every((color) => color === tube[0])));
}

const SUDOKU_SIZE = 6;
export function sudokuPeers(left: number, right: number) {
  const leftRow = Math.floor(left / 6), rightRow = Math.floor(right / 6);
  const leftCol = left % 6, rightCol = right % 6;
  return leftRow === rightRow || leftCol === rightCol ||
    (Math.floor(leftRow / 2) === Math.floor(rightRow / 2) && Math.floor(leftCol / 3) === Math.floor(rightCol / 3));
}

function shuffled<T>(items: readonly T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [result[i], result[j]] = [result[j]!, result[i]!];
  }
  return result;
}

function solutions(board: number[]): number {
  const index = board.indexOf(0);
  if (index < 0) return 1;
  let count = 0;
  for (let digit = 1; digit <= SUDOKU_SIZE && count < 2; digit++) {
    if (board.some((value, other) => value === digit && sudokuPeers(index, other))) continue;
    board[index] = digit;
    count += solutions(board);
  }
  board[index] = 0;
  return count;
}

export function makeSudoku(level: number) {
  const digits = shuffled([1, 2, 3, 4, 5, 6]);
  const rows = shuffled([0, 1, 2]).flatMap((band) => shuffled([2 * band, 2 * band + 1]));
  const columns = shuffled([0, 1]).flatMap((stack) => shuffled([3 * stack, 3 * stack + 1, 3 * stack + 2]));
  const answer = rows.flatMap((row) => columns.map((column) => digits[(row * 3 + Math.floor(row / 2) + column) % 6]!));
  const givens = [...answer];
  let blanks = 0;
  for (const cell of shuffled(answer.map((_, index) => index))) {
    givens[cell] = 0;
    if (solutions(givens) !== 1) givens[cell] = answer[cell]!;
    else if (++blanks >= Math.min(24, 13 + level)) break;
  }
  return { answer, givens };
}

export const WINNING_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]] as const;
export type Mark = "X" | "O";
export function ticWinner(board: readonly (Mark | null)[]) {
  return WINNING_LINES.find(([a, b, c]) => board[a] && board[a] === board[b] && board[b] === board[c]);
}

function ticValue(board: (Mark | null)[], turn: Mark, depth: number): number {
  const win = ticWinner(board);
  if (win) return board[win[0]] === "O" ? 10 - depth : depth - 10;
  if (board.every(Boolean)) return 0;
  const scores = board.flatMap((mark, index) => {
    if (mark) return [];
    board[index] = turn;
    const value = ticValue(board, turn === "O" ? "X" : "O", depth + 1);
    board[index] = null;
    return [value];
  });
  return turn === "O" ? Math.max(...scores) : Math.min(...scores);
}

export function computerMove(board: (Mark | null)[], difficulty: string) {
  const available = board.flatMap((mark, index) => mark ? [] : [index]);
  if (difficulty === "easy") return available[randomIndex(available.length)];
  let bestScore = -Infinity, bestMove = available[0];
  for (const index of available) {
    const next = [...board];
    next[index] = "O";
    if (difficulty === "normal") {
      if (ticWinner(next)) return index;
      next[index] = "X";
      if (ticWinner(next)) bestMove = index;
      continue;
    }
    const score = ticValue(next, "X", 0);
    if (score > bestScore) {
      bestMove = index;
      bestScore = score;
    }
  }
  return bestMove;
}
