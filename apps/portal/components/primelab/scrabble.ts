export const SIZE = 15;
export const CENTER = 112;
export const LETTER_POINTS: Record<string, number> = Object.fromEntries(
  ["AEILNORSTU", "DG", "BCMP", "FHVWY", "K", "", "", "JX", "", "QZ"].flatMap((letters, i) =>
    [...letters].map((letter) => [letter, i + 1])),
);
const DISTRIBUTION = { A: 9, B: 2, C: 2, D: 4, E: 12, F: 2, G: 3, H: 2, I: 9, J: 1, K: 1, L: 4, M: 2, N: 6, O: 8, P: 2, Q: 1, R: 6, S: 4, T: 6, U: 4, V: 2, W: 2, X: 1, Y: 2, Z: 1, "?": 2 };
export type Tile = { letter: string; points: number };
export type Placed = Tile & { cell: number; rack?: number };

export function newBag() {
  const bag = Object.entries(DISTRIBUTION).flatMap(([letter, count]) =>
    Array.from({ length: count }, () => ({ letter, points: LETTER_POINTS[letter] ?? 0 })));
  for (let i = bag.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [bag[i], bag[j]] = [bag[j]!, bag[i]!];
  }
  return bag;
}

const PREMIUMS = {
  TW: ["0,0", "0,7", "7,0"], DW: ["1,1", "2,2", "3,3", "4,4", "7,7"],
  TL: ["1,5", "5,1", "5,5"], DL: ["0,3", "2,6", "3,0", "3,7", "6,2", "6,6", "7,3"],
};

export function premium(cell: number) {
  const row = Math.floor(cell / SIZE), col = cell % SIZE;
  const key = `${Math.min(row, 14 - row)},${Math.min(col, 14 - col)}`;
  return Object.entries(PREMIUMS).find(([, cells]) => cells.includes(key))?.[0] ?? "";
}

function inLine(cell: number, offset: number, axis: number) {
  return cell + offset >= 0 && cell + offset < 225 &&
    (axis === SIZE || Math.floor(cell / SIZE) === Math.floor((cell + offset) / SIZE));
}

function wordCells(cell: number, axis: number, tiles: Map<number, Tile>) {
  let first = cell;
  while (inLine(first, -axis, axis) && tiles.has(first - axis)) first -= axis;
  const result = [first];
  while (inLine(result.at(-1)!, axis, axis) && tiles.has(result.at(-1)! + axis)) result.push(result.at(-1)! + axis);
  return result;
}

export function scorePlay(board: ReadonlyMap<number, Tile>, placed: readonly Placed[], dictionary: ReadonlySet<string>) {
  if (!placed.length) return { error: "Place letters before submitting." } as const;
  const first = placed[0]!.cell;
  const horizontal = placed.every((tile) => Math.floor(tile.cell / SIZE) === Math.floor(first / SIZE));
  const vertical = placed.every((tile) => tile.cell % SIZE === first % SIZE);
  if (!horizontal && !vertical) return { error: "Place the letters in one row or column." } as const;
  const tiles = new Map(board);
  const fresh = new Set<number>();
  for (const tile of placed) {
    if (tiles.has(tile.cell) || tile.cell < 0 || tile.cell >= 225) return { error: "Use empty squares." } as const;
    tiles.set(tile.cell, tile);
    fresh.add(tile.cell);
  }
  if (!board.size && !fresh.has(CENTER)) return { error: "Cover the centre star with the first word." } as const;
  const axis = horizontal ? 1 : SIZE;
  const main = wordCells(first, axis, tiles);
  if (placed.length > 1 && placed.some((tile) => !main.includes(tile.cell))) return { error: "Fill the gaps in your word." } as const;
  const words = [main, ...placed.map((tile) => wordCells(tile.cell, axis === 1 ? SIZE : 1, tiles))].filter((cells) => cells.length > 1);
  if (!words.length || (board.size > 0 && words.every((cells) => cells.every((cell) => fresh.has(cell))))) {
    return { error: "Make a word of at least two letters that connects to the board." } as const;
  }
  let score = placed.length === 7 ? 50 : 0;
  const names: string[] = [];
  for (const cells of words) {
    const name = cells.map((cell) => tiles.get(cell)!.letter).join("");
    if (!dictionary.has(name)) return { error: `${name} is outside this game's English word list.` } as const;
    names.push(name);
    let subtotal = 0, multiplier = 1;
    for (const cell of cells) {
      const bonus = fresh.has(cell) ? premium(cell) : "";
      subtotal += tiles.get(cell)!.points * (bonus === "DL" ? 2 : bonus === "TL" ? 3 : 1);
      multiplier *= bonus === "DW" ? 2 : bonus === "TW" ? 3 : 1;
    }
    score += subtotal * multiplier;
  }
  return { score, words: names } as const;
}

type WordPlay = { placed: Placed[]; score: number; words: string[] };

export function findWord(board: ReadonlyMap<number, Tile>, rack: readonly Tile[], dictionary: ReadonlySet<string>, smallWords: readonly string[]): WordPlay | null {
  let best: WordPlay | null = null;
  let bestScore = -1;
  const anchors = board.size ? [...board.keys()].flatMap((cell) =>
    [-SIZE, -1, 1, SIZE].filter((offset) => inLine(cell, offset, Math.abs(offset)) && !board.has(cell + offset)).map((offset) => cell + offset)) : [CENTER];
  const cells = [...new Set(anchors)];
  for (const word of smallWords) {
    for (const anchor of cells) {
      for (const axis of [1, SIZE]) {
        for (let position = 0; position < word.length; position++) {
          const start = anchor - position * axis;
          const end = start + (word.length - 1) * axis;
          if (start < 0 || end >= 225 || (axis === 1 && Math.floor(start / SIZE) !== Math.floor(end / SIZE))) continue;
          const used = new Set<number>();
          const placed: Placed[] = [];
          let possible = true;
          for (let i = 0; i < word.length; i++) {
            const cell = start + i * axis, letter = word[i]!;
            const existing = board.get(cell);
            if (existing) {
              if (existing.letter !== letter) { possible = false; break; }
              continue;
            }
            let index = rack.findIndex((tile, j) => tile.letter === letter && !used.has(j));
            if (index < 0) index = rack.findIndex((tile, j) => tile.letter === "?" && !used.has(j));
            if (index < 0) { possible = false; break; }
            used.add(index);
            placed.push({ letter, points: rack[index]!.points, cell, rack: index });
          }
          if (!possible || !placed.length) continue;
          const result = scorePlay(board, placed, dictionary);
          if (result.score !== undefined && result.score > bestScore) {
            best = { placed, score: result.score, words: result.words };
            bestScore = result.score;
          }
        }
      }
    }
    if (bestScore >= 20) break;
  }
  return best;
}
