"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { computerMove, makeSudoku, pourWater, sudokuPeers, ticWinner, waterSolved, type Mark } from "./puzzles";
import type { RoundProps } from "./BlockGames";
import styles from "./PrimeLab.module.css";

export function TicTacToe({ onScore, onEnd, arcade }: RoundProps) {
  const [board, setBoard] = useState<(Mark | null)[]>(() => Array(9).fill(null));
  const [turn, setTurn] = useState<Mark>("X");
  const [mode, setMode] = useState("normal");
  const [round, setRound] = useState(1);
  const [wins, setWins] = useState({ X: 0, O: 0 });
  const win = ticWinner(board);
  const winner = win && board[win[0]];
  const finished = !!win || board.every(Boolean);

  function play(cell: number, mark: Mark) {
    const next = [...board];
    next[cell] = mark;
    setBoard(next);
    setTurn(mark === "X" ? "O" : "X");
    const winning = ticWinner(next);
    const nextWins = { ...wins };
    if (winning) {
      nextWins[mark]++;
      setWins(nextWins);
    }
    if (winning || next.every(Boolean)) {
      const draws = round - nextWins.X - nextWins.O;
      const points = arcade ? nextWins.X * 100 + draws * 25 : Math.min(100, nextWins.X * 30 + draws * 10);
      onScore(points);
      if (round === 5) onEnd(points);
    }
  }

  useEffect(() => {
    if (mode === "two" || finished || turn !== "O") return;
    const timer = window.setTimeout(() => {
      const move = computerMove(board, mode);
      if (move !== undefined) play(move, "O");
    }, 330);
    return () => window.clearTimeout(timer);
  });

  return <div className={styles.frame} data-game="tic">
    <div className={styles.controls}><label>Opponent{" "}
      <select value={mode} onChange={(event) => { setMode(event.target.value); setBoard(Array(9).fill(null)); setTurn("X"); setRound(1); setWins({ X: 0, O: 0 }); onScore(0); }}>
        <option value="easy">Easy computer</option><option value="normal">Normal computer</option><option value="hard">Hard computer</option><option value="two">Local two-player</option>
      </select></label></div>
    <div className={styles.stat}><span>X {wins.X}</span><strong>Round {round}</strong><span>O {wins.O}</span></div>
    <div className={styles.ticBoard}>
      {board.map((mark, cell) => <button key={cell} type="button" data-mark={mark ?? undefined}
        data-winning={win?.some((index) => index === cell) || undefined} disabled={!!mark || finished || (mode !== "two" && turn === "O")}
        aria-label={mark ?? `Empty square ${cell + 1}`} onClick={() => play(cell, turn)}>
        {mark && <svg viewBox="0 0 100 100" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="12" strokeLinecap="round">
          {mark === "X" ? <path d="M25 25l50 50m0-50L25 75" /> : <circle cx="50" cy="50" r="30" />}
        </svg>}
      </button>)}
    </div>
    <p className={styles.hint} role="status">{finished ? winner ? `${winner} wins the round!` : "Draw." : turn === "O" && mode !== "two" ? "Computer is thinking…" : `${turn} to play`}</p>
    {finished && <div className={styles.controls}><button type="button" onClick={() => { setBoard(Array(9).fill(null)); setTurn("X"); setRound(round + 1); }}>Next round →</button></div>}
  </div>;
}

const WATER_LEVELS = [
  [[0], [0, 1], [1]],
  [[0, 1, 2, 0], [1, 2, 0, 1], [2, 0, 1, 2], [], []],
  [[0, 1, 2, 3], [3, 2, 1, 0], [1, 3, 0, 2], [2, 0, 3, 1], [], []],
  [[0, 1, 2, 3], [3, 4, 0, 1], [1, 2, 3, 4], [4, 0, 1, 2], [2, 3, 4, 0], [], []],
];
const LIQUIDS = [
  ["#fb5969", "red"], ["#ffda36", "yellow"], ["#35bdf8", "blue"], ["#42df94", "green"], ["#bf8dfb", "purple"],
];

function waterLevel(index: number) {
  const layout = WATER_LEVELS[index === 0 ? 0 : 1 + (index - 1) % (WATER_LEVELS.length - 1)]!;
  return layout.map((tube) => tube.map((color) => (color + Math.floor(index / WATER_LEVELS.length)) % LIQUIDS.length));
}

export function WaterSort({ onScore, onEnd, learn, arcade }: RoundProps) {
  const [level, setLevel] = useState(0);
  const [tubes, setTubes] = useState(() => waterLevel(0));
  const [selected, setSelected] = useState<number | null>(null);
  const [history, setHistory] = useState<number[][][]>([]);
  const [message, setMessage] = useState("");
  const [pour, setPour] = useState<{ from: number; x: number; y: number } | null>(null);
  const buttons = useRef(new Map<number, HTMLButtonElement>());
  const transfer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(transfer.current), []);
  const capacity = level === 0 ? 2 : 4;
  const complete = waterSolved(tubes, capacity);

  function select(index: number) {
    if (complete || pour) return;
    if (selected === null) {
      if (tubes[index]!.length) setSelected(index);
      setMessage("");
      return;
    }
    setSelected(null);
    if (selected === index) return;
    const next = pourWater(tubes, selected, index, capacity);
    if (!next) { setMessage("Pour into an empty tube or onto the same color."); return; }
    const from = buttons.current.get(selected)?.getBoundingClientRect();
    const to = buttons.current.get(index)?.getBoundingClientRect();
    const animate = !!from && !!to && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (animate) setPour({ from: selected, x: to.left - from.left, y: to.top - from.top });
    transfer.current = setTimeout(() => {
      setHistory([...history, tubes]);
      setTubes(next);
      setPour(null);
      if (waterSolved(next, capacity)) {
        const score = arcade ? (level + 1) * 10 : Math.min(100, (level + 1) * 10);
        onScore(score);
        if (level === 12) onEnd(score);
      }
    }, animate ? 520 : 0);
  }

  function reset(index: number) {
    setLevel(index);
    setTubes(waterLevel(index));
    setHistory([]);
    setSelected(null);
    setMessage("");
  }

  return <div className={styles.frame} data-game="water">
    <div className={styles.stat}><span>Level</span><strong>{level + 1}</strong></div>
    <div className={styles.tubes}>
      {tubes.map((tube, index) => <button type="button" key={index} className={styles.tube} aria-pressed={selected === index}
        ref={(node) => { if (node) buttons.current.set(index, node); else buttons.current.delete(index); }}
        data-pouring={pour?.from === index || undefined}
        style={pour?.from === index ? { "--pour-x": `${pour.x}px`, "--pour-y": `${pour.y}px`, "--pour-angle": pour.x < 0 ? "-70deg" : "70deg" } as CSSProperties : undefined}
        disabled={!!pour}
        aria-label={`Tube ${index + 1}: ${tube.map((color) => LIQUIDS[color]![1]).join(", ") || "empty"}`}
        onClick={() => select(index)}>
        {tube.map((color, slot) => <span key={slot} style={{ backgroundColor: LIQUIDS[color]![0], height: `${92 / capacity}%` }} />)}
      </button>)}
    </div>
    <div className={styles.controls}>
      <button type="button" disabled={!history.length || complete || !!pour} onClick={() => { setTubes(history.at(-1)!); setHistory(history.slice(0, -1)); setSelected(null); setMessage(""); }}>Undo</button>
      <button type="button" disabled={!!pour} onClick={() => reset(level)}>Restart</button>
      {!complete && learn && <button type="button" disabled={!!pour} onClick={() => learn(() => {
        setTubes((current) => [...current, []]);
        setHistory((current) => current.map((move) => [...move, []]));
        setMessage("An empty tube is ready.");
      })}>Earn an empty tube</button>}
      {complete && <button type="button" onClick={() => reset(level + 1)}>Next level →</button>}
    </div>
    <p className={styles.hint} role="status">{complete ? "All colors sorted!" : message || "Tap a tube, then tap where to pour its top color."}</p>
  </div>;
}

export function Sudoku({ onScore, onEnd, learn, arcade }: RoundProps) {
  const [level, setLevel] = useState(1);
  const [puzzle, setPuzzle] = useState(() => makeSudoku(1));
  const [board, setBoard] = useState(puzzle.givens);
  const [selected, setSelected] = useState<number | null>(null);
  const [notesMode, setNotesMode] = useState(false);
  const [notes, setNotes] = useState<Record<number, number[]>>({});
  const complete = board.every((digit, index) => digit === puzzle.answer[index]);

  function fill(cell: number, digit: number) {
    const next = board.map((value, index) => index === cell ? digit : value);
    setBoard(next);
    setNotes({ ...notes, [cell]: [] });
    if (next.every((value, index) => value === puzzle.answer[index])) {
      const score = arcade ? level * 20 : Math.min(100, level * 20);
      onScore(score);
      if (level === 10) onEnd(score);
    }
  }

  function enter(digit: number) {
    if (selected === null || puzzle.givens[selected] || complete) return;
    if (notesMode && digit) {
      const current = notes[selected] ?? [];
      setNotes({ ...notes, [selected]: current.includes(digit) ? current.filter((value) => value !== digit) : [...current, digit].sort() });
      return;
    }
    fill(selected, digit);
  }

  return <div className={styles.frame} data-game="sudoku" onKeyDown={(event) => {
    if (/^[1-6]$/.test(event.key)) enter(Number(event.key));
    if (event.key === "Backspace" || event.key === "Delete") { event.preventDefault(); enter(0); }
  }}>
    <div className={styles.stat}><span>Level</span><strong>{level}</strong></div>
    <div className={styles.sudokuBoard}>
      {board.map((digit, index) => <button type="button" key={index}
        aria-label={`Row ${Math.floor(index / 6) + 1}, column ${index % 6 + 1}: ${digit || "empty"}`}
        aria-pressed={selected === index} data-given={!!puzzle.givens[index] || undefined}
        data-peer={selected !== null && sudokuPeers(selected, index) || undefined}
        data-conflict={!!digit && board.some((value, other) => other !== index && value === digit && sudokuPeers(index, other)) || undefined}
        onClick={() => setSelected(index)}>
        {digit || <small>{notes[index]?.join(" ")}</small>}
      </button>)}
    </div>
    <div className={styles.digits}>{[1, 2, 3, 4, 5, 6].map((digit) => <button type="button" key={digit} onClick={() => enter(digit)}>{digit}</button>)}</div>
    <div className={styles.controls}>
      <button type="button" aria-pressed={notesMode} onClick={() => setNotesMode(!notesMode)}>Notes {notesMode ? "on" : "off"}</button>
      <button type="button" onClick={() => enter(0)}>Erase</button>
      {!complete && learn && <button type="button" onClick={() => learn(() => {
        const cell = selected !== null && board[selected] !== puzzle.answer[selected] ? selected : board.findIndex((value, index) => value !== puzzle.answer[index]);
        if (cell >= 0) { setSelected(cell); fill(cell, puzzle.answer[cell]!); }
      })}>Earn a number hint</button>}
      {complete && <button type="button" onClick={() => {
        const next = makeSudoku(level + 1);
        setPuzzle(next); setBoard(next.givens); setSelected(null); setNotes({}); setLevel(level + 1);
      }}>Next puzzle →</button>}
    </div>
    <p className={styles.hint} role="status">{complete ? "Puzzle solved!" : "Use 1–6 once in each row, column and outlined box."}</p>
  </div>;
}
