
import { Chess } from "chess.js";
import { newBag, scorePlay, type Tile, type Placed } from "@/components/primelab/scrabble";

export type MatchKind = "chess" | "scrabble";
export type ChessState = { history: string[] };
export type WordState = {
  board: Placed[]; bag: Tile[]; racks: [Tile[], Tile[]]; scores: [number, number];
  passes: number; message: string;
};
export type MatchAction =
  | { type: "move"; from: string; to: string; promotion?: string }
  | { type: "word"; tiles: { cell: number; rack: number; letter?: string }[] }
  | { type: "pass" | "swap" | "undo" | "resign" };
export type RoomView = {
  id: string; kind: MatchKind; revision: number; status: string; turn: number; side: 0 | 1;
  hostName: string; guestName: string | null; expiresAt: string; rewardUses: number;
  chess?: ChessState;
  scrabble?: { board: Placed[]; rack: Tile[]; scores: [number, number]; bagCount: number; opponentTiles: number; message: string };
};

export function initialMatch(kind: MatchKind): ChessState | WordState {
  if (kind === "chess") return { history: [] };
  const bag = newBag();
  return { board: [], bag, racks: [bag.splice(0, 7), bag.splice(0, 7)], scores: [0, 0], passes: 0, message: "Cover the star with your first word." };
}

export function chessPosition(state: ChessState) {
  const position = new Chess();
  for (const move of state.history) position.move(move);
  return position;
}

export function advanceMatch(kind: MatchKind, raw: unknown, turn: number, actor: 0 | 1, action: MatchAction, dictionary: ReadonlySet<string>) {
  if (action.type === "resign") {
    const scores: [number, number] = kind === "chess" ? (actor === 0 ? [0, 100] : [100, 0]) : [...(raw as WordState).scores];
    return { state: raw as ChessState | WordState, turn, finished: true, scores };
  }
  if (kind === "chess") {
    const state = raw as ChessState;
    if (action.type === "undo") {
      if (!state.history.length) throw new Error("There are no moves to undo.");
      const lastMover = (state.history.length - 1) % 2;
      const count = lastMover === actor ? 1 : Math.min(2, state.history.length);
      const next = { history: state.history.slice(0, -count) };
      return { state: next, turn: next.history.length % 2, finished: false, scores: [0, 0] as [number, number] };
    }
    if (turn !== actor) throw new Error("Wait for your turn.");
    if (action.type !== "move") throw new Error("Choose a legal chess move.");
    const game = chessPosition(state);
    game.move({ from: action.from, to: action.to, promotion: action.promotion || "q" });
    const next = { history: game.history() };
    const winner = game.isCheckmate() ? actor : null;
    const scores: [number, number] = winner === 0 ? [100, 0] : winner === 1 ? [0, 100] : [50, 50];
    return { state: next, turn: game.turn() === "w" ? 0 : 1, finished: game.isGameOver(), scores };
  }

  if (turn !== actor) throw new Error("Wait for your turn.");
  const state = raw as WordState;
  const next: WordState = JSON.parse(JSON.stringify(state));
  const board = new Map(next.board.map(tile => [tile.cell, tile]));
  const rack = next.racks[actor]!;
  let played: Placed[] = [];
  let points = 0;
  if (action.type === "word") {
    if (!Array.isArray(action.tiles) || !action.tiles.length || action.tiles.length > 7) throw new Error("Place one to seven tiles.");
    const used = new Set<number>();
    const cells = new Set<number>();
    played = action.tiles.map(tile => {
      if (!Number.isInteger(tile.rack) || !Number.isInteger(tile.cell) || used.has(tile.rack) || cells.has(tile.cell)) throw new Error("Choose different rack tiles and board squares.");
      const original = rack[tile.rack];
      if (!original) throw new Error("That rack tile is unavailable.");
      const letter = original.letter === "?" ? tile.letter : original.letter;
      if (!letter || !/^[A-Z]$/.test(letter)) throw new Error("Choose a letter for the blank tile.");
      used.add(tile.rack);
      cells.add(tile.cell);
      return { cell: tile.cell, rack: tile.rack, letter, points: original.points };
    });
    const scored = scorePlay(board, played, dictionary);
    if (scored.error) throw new Error(scored.error);
    points = scored.score!;
    for (const tile of played) board.set(tile.cell, { cell: tile.cell, letter: tile.letter, points: tile.points });
    next.board = [...board.values()];
    next.racks[actor] = rack.filter((_, index) => !used.has(index));
    next.racks[actor].push(...next.bag.splice(0, 7 - next.racks[actor].length));
    next.message = "Played " + scored.words!.join(", ") + " for " + points + " points.";
  } else if (action.type === "swap") {
    if (next.bag.length < 7) throw new Error("At least seven tiles must remain to swap.");
    const old = [...rack];
    next.racks[actor] = next.bag.splice(0, old.length);
    for (const tile of old) next.bag.splice(Math.floor(Math.random() * (next.bag.length + 1)), 0, tile);
    next.message = "Tiles swapped.";
  } else if (action.type === "pass") {
    next.message = "Turn passed.";
  } else throw new Error("Choose a word, pass or tile swap.");

  next.scores[actor] += points;
  next.passes = played.length ? 0 : next.passes + 1;
  const finished = next.passes >= 6 || (next.bag.length === 0 && next.racks[actor].length === 0);
  if (finished) {
    const deductions = next.racks.map(tiles => tiles.reduce((sum, tile) => sum + tile.points, 0));
    next.scores = next.scores.map((score, side) => Math.max(0, score - deductions[side]! + (!next.racks[side]!.length ? deductions[1 - side]! : 0))) as [number, number];
  }
  return { state: next, turn: 1 - turn, finished, scores: next.scores };
}

export function parseMatchAction(value: unknown): MatchAction {
  const invalid = (): never => { throw Object.assign(new Error("Choose a valid game action."), { status: 400 }); };
  if (!value || typeof value !== "object") return invalid();
  const row = value as Record<string, unknown>;
  if (["pass", "swap", "undo", "resign"].includes(String(row.type))) return { type: row.type as "pass" | "swap" | "undo" | "resign" };
  if (row.type === "move" && typeof row.from === "string" && /^[a-h][1-8]$/.test(row.from) && typeof row.to === "string" && /^[a-h][1-8]$/.test(row.to) && (row.promotion === undefined || /^[qrbn]$/.test(String(row.promotion)))) return { type: "move", from: row.from, to: row.to, promotion: row.promotion as string | undefined };
  if (row.type === "word" && Array.isArray(row.tiles) && row.tiles.length > 0 && row.tiles.length <= 7) {
    const tiles = row.tiles.map(tile => {
      if (!tile || !Number.isInteger(tile.cell) || tile.cell < 0 || tile.cell >= 225 || !Number.isInteger(tile.rack) || tile.rack < 0 || tile.rack >= 7 || (tile.letter !== undefined && !/^[A-Z]$/.test(tile.letter))) return invalid();
      return { cell: tile.cell as number, rack: tile.rack as number, letter: tile.letter as string | undefined };
    });
    return { type: "word", tiles };
  }
  return invalid();
}
