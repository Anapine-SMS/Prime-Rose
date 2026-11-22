"use client";

import { useEffect, useMemo, useState } from "react";
import { Chess, type Move, type PieceSymbol, type Square } from "chess.js";
import { randomIndex } from "./puzzles";
import type { RoundProps } from "./BlockGames";
import { ChessPiece } from "./ChessPiece";
import styles from "./PrimeLab.module.css";

const PIECES = { p: ["Pawn", "♟"], n: ["Knight", "♞"], b: ["Bishop", "♝"], r: ["Rook", "♜"], q: ["Queen", "♛"], k: ["King", "♚"] };
const VALUES = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const PROMOTIONS: PieceSymbol[] = ["q", "r", "b", "n"];

function moveValue(game: Chess, move: Move) {
  game.move(move);
  const won = game.isCheckmate();
  const draw = game.isDraw();
  const replies = game.moves({ verbose: true });
  const threatened = Math.max(0, ...replies.map((reply) => reply.captured ? VALUES[reply.captured] : 0));
  game.undo();
  if (won) return 100000;
  if (draw) return 0;
  const center = 7 - Math.abs(move.to.charCodeAt(0) - 100.5) - Math.abs(Number(move.to[1]) - 4.5);
  return (move.captured ? VALUES[move.captured] : 0) + (move.promotion ? VALUES[move.promotion] - 100 : 0) - threatened + center;
}

function replay(history: readonly string[]) {
  const game = new Chess();
  for (const move of history) game.move(move);
  return game;
}

export default function ChessGame({ onScore, onEnd, learn, paused, arcade, remote }: RoundProps & { remote?: { history: string[]; side: 0 | 1; onMove: (move: { type: "move"; from: string; to: string; promotion?: string }) => void; onUndo: () => void } }) {
  const [localHistory, setHistory] = useState<string[]>([]);
  const history = remote?.history ?? localHistory;
  const [mode, setMode] = useState("computer");
  const [selected, setSelected] = useState<Square | null>(null);
  const [promotion, setPromotion] = useState<Move[] | null>(null);
  const [hint, setHint] = useState<Square | null>(null);
  const [flipped, setFlipped] = useState(false);
  const game = useMemo(() => replay(history), [history]);
  const possible = selected ? game.moves({ square: selected, verbose: true }) : [];
  const finished = game.isGameOver();
  const thinking = remote ? (game.turn() === "w" ? 0 : 1) !== remote.side : !finished && mode === "computer" && game.turn() === "b";

  function apply(move: Move) {
    if (remote) { remote.onMove({ type: "move", from: move.from, to: move.to, promotion: move.promotion }); setSelected(null); setPromotion(null); setHint(null); return; }
    const next = replay([...history, move.san]);
    setHistory([...history, move.san]);
    setSelected(null);
    setHint(null);
    setPromotion(null);
    if (next.isCheckmate()) onEnd(move.color === "w" ? 100 : 0);
    else if (next.isDraw()) onEnd(50);
    else {
      const balance = next.board().flat().reduce((total, piece) => total + (piece ? VALUES[piece.type] * (piece.color === "w" ? 1 : -1) : 0), 0);
      onScore(Math.max(0, Math.min(95, Math.round(50 + balance / 30))));
    }
  }

  useEffect(() => {
    if (!thinking || paused || remote) return;
    const timer = window.setTimeout(() => {
      const position = replay(history);
      const moves = position.moves({ verbose: true });
      const ranked = moves.map((move) => ({ move, value: moveValue(position, move) })).sort((a, b) => b.value - a.value);
      const best = ranked.filter((entry) => entry.value >= ranked[0]!.value - 1);
      const move = best[randomIndex(best.length)]?.move;
      if (move) apply(move);
    }, 340);
    return () => window.clearTimeout(timer);
  });

  function choose(square: Square) {
    if (paused || finished || thinking || promotion) return;
    const choices = possible.filter((move) => move.to === square);
    if (choices.length > 1) setPromotion(choices);
    else if (choices[0]) apply(choices[0]);
    else setSelected(square !== selected && game.get(square)?.color === game.turn() ? square : null);
  }

  function reset(nextHistory: string[]) {
    setHistory(nextHistory);
    setSelected(null);
    setHint(null);
    setPromotion(null);
    onScore(0);
  }

  function suggest() {
    const position = replay(history);
    const suggested = position.moves({ verbose: true }).map((move) => ({ move, value: moveValue(position, move) })).sort((a, b) => b.value - a.value)[0]?.move;
    setSelected(suggested?.from ?? null);
    setHint(suggested?.to ?? null);
  }

  const board = game.board();
  const view = flipped ? [...board].reverse().map((row) => [...row].reverse()) : board;
  return <div className={styles.frame} data-game="chess">
    {!remote && <div className={styles.controls}><label>Opponent{" "}
      <select value={mode} onChange={(event) => { setMode(event.target.value); reset([]); }}>
        <option value="computer">Beginner computer</option><option value="two">Local two-player</option>
      </select></label></div>}
    <div className={styles.chessBoard}>
      {view.flatMap((row, y) => row.map((piece, x) => {
        const file = flipped ? 7 - x : x, rank = flipped ? y + 1 : 8 - y;
        const square = `${"abcdefgh"[file]}${rank}` as Square;
        return <button type="button" key={square} data-dark={(x + y) % 2 === 1 || undefined}
          data-target={possible.some((move) => move.to === square) || undefined} data-hint={hint === square || undefined}
          data-color={piece?.color} aria-pressed={selected === square} aria-disabled={thinking || finished || !!promotion}
          aria-label={`${square}${piece ? `, ${piece.color === "w" ? "white" : "black"} ${PIECES[piece.type][0]}` : ""}`}
          onClick={() => choose(square)}>
          {x === 0 && <small className={styles.rank}>{rank}</small>}
          {y === 7 && <small className={styles.file}>{"abcdefgh"[file]}</small>}
          {piece && <ChessPiece type={piece.type} color={piece.color} />}
        </button>;
      }))}
    </div>
    {promotion && <div className={styles.controls}>
      <span>Promote to</span>{PROMOTIONS.map((piece) => <button type="button" key={piece} onClick={() => {
        const move = promotion.find((item) => item.promotion === piece);
        if (move) apply(move);
      }}>{PIECES[piece][0]}</button>)}
    </div>}
    <p className={styles.hint} role="status">{thinking ? remote ? "Waiting for the other player…" : "Computer is thinking…" :
      `${game.turn() === "w" ? "White" : "Black"} to move${game.inCheck() ? " · check" : ""}`}</p>
    <div className={styles.controls}>
      <button type="button" disabled={!history.length || paused || thinking || (arcade && !learn)} onClick={() => {
        if (remote) { remote.onUndo(); return; }
        const undo = () => reset(history.slice(0, -Math.min(history.length, mode === "computer" && !thinking ? 2 : 1)));
        if (learn) learn(undo); else if (!arcade) undo();
      }}>{learn ? "Earn undo" : "Undo"}</button>
      {(learn || !arcade) && <button type="button" disabled={paused || thinking || finished} onClick={() => learn ? learn(suggest) : suggest()}>{learn ? "Earn a move hint" : "Hint"}</button>}
      <button type="button" onClick={() => setFlipped(!flipped)}>Flip board</button>
    </div>
  </div>;
}
