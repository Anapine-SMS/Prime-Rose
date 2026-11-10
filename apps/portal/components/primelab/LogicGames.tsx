"use client";

import { useEffect, useRef, useState } from "react";
import { computerMove, makeSudoku, pourWater, sudokuPeers, ticWinner, waterSolved, type Mark } from "./puzzles";
import type { RoundProps } from "./BlockGames";
import styles from "./PrimeLab.module.css";

const PATHS = [
  [6, 7, 8, 9],
  [0, 1, 2, 3, 9, 15, 14, 13, 7, 8],
  [0, 6, 12, 13, 14, 8, 7, 1, 2, 3, 9, 15, 21, 20, 19],
  [0, 1, 2, 3, 4, 10, 16, 22, 21, 20, 14, 8, 7, 13, 19, 18, 12, 6],
  [6, 0, 1, 7, 13, 12, 18, 24, 25, 26, 20, 14, 8, 2, 3, 4, 10, 9, 15, 16, 22, 28, 27],
  [2, 1, 0, 6, 7, 8, 14, 13, 12, 18, 19, 25, 24, 30, 31, 32, 26, 20, 21, 27, 33, 34, 28, 22, 16, 15, 9, 10, 11, 17, 23, 29, 35],
];

function lineLevel(index: number) {
  const transform = Math.floor(index / PATHS.length) % 4;
  return PATHS[index % PATHS.length]!.map((cell) => {
    const row = Math.floor(cell / 6), column = cell % 6;
    return (transform & 1 ? 5 - row : row) * 6 + (transform & 2 ? 5 - column : column);
  });
}

export function OneLine({ onScore, onEnd, learn, arcade }: RoundProps) {
  const [level, setLevel] = useState(0);
  const cells = lineLevel(level);
  const [path, setPath] = useState(() => [cells[0]!]);
  const pathRef = useRef(path);
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const complete = path.length === cells.length;

  function visit(cell: number) {
    const trail = pathRef.current;
    const last = trail.at(-1)!;
    if (!cells.includes(cell) || trail.length === cells.length) return;
    if (cell === trail.at(-2)) {
      pathRef.current = trail.slice(0, -1);
    } else {
      const distance = Math.abs(Math.floor(last / 6) - Math.floor(cell / 6)) + Math.abs(last % 6 - cell % 6);
      if (distance !== 1 || trail.includes(cell)) return;
      pathRef.current = [...trail, cell];
    }
    setPath(pathRef.current);
    if (pathRef.current.length === cells.length) {
      const score = arcade ? (level + 1) * 5 : Math.min(100, (level + 1) * 5);
      onScore(score);
      if (level === PATHS.length * 4 - 1) onEnd(score);
    }
  }

  function reset(index: number) {
    setLevel(index);
    pathRef.current = [lineLevel(index)[0]!];
    setPath(pathRef.current);
  }

  const rows = cells.map((cell) => Math.floor(cell / 6)), columns = cells.map((cell) => cell % 6);
  const top = Math.min(...rows), left = Math.min(...columns);
  const height = Math.max(...rows) - top + 1, width = Math.max(...columns) - left + 1;

  return <div className={styles.frame} data-game="line">
    <div className={styles.stat}><span>Level</span><strong>{level + 1}</strong></div>
    <div className={styles.lineBoard} style={{ gridTemplateColumns: `repeat(${width}, minmax(0, 1fr))`, maxWidth: width * 60 }}
      onPointerDown={(event) => {
        const cell = Number((event.target as HTMLElement).closest<HTMLElement>("[data-cell]")?.dataset.cell);
        if (!cells.includes(cell)) return;
        pointer.current = { x: event.clientX, y: event.clientY };
        visit(cell);
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const last = pointer.current;
        if (!last) return;
        const dx = event.clientX - last.x, dy = event.clientY - last.y;
        const stride = event.currentTarget.clientWidth / width / 3;
        const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / Math.max(4, stride)));
        for (let step = 1; step <= steps; step++) {
          const hit = document.elementFromPoint(last.x + dx * step / steps, last.y + dy * step / steps);
          const button = hit?.closest<HTMLElement>("[data-cell]");
          if (button && event.currentTarget.contains(button)) visit(Number(button.dataset.cell));
        }
        pointer.current = { x: event.clientX, y: event.clientY };
      }}
      onLostPointerCapture={() => { pointer.current = null; }}>
      {Array.from({ length: height * width }, (_, index) => {
        const cell = (top + Math.floor(index / width)) * 6 + left + index % width;
        const step = path.indexOf(cell);
        return cells.includes(cell) ? <button key={cell} type="button" data-cell={cell} data-filled={step >= 0 || undefined}
          aria-label={`Row ${Math.floor(index / width) + 1}, column ${index % width + 1}`}
          onClick={(event) => { if (event.detail === 0) visit(cell); }} /> : <span key={cell} />;
      })}
      <svg className={styles.lineTrail} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <polyline points={path.map((cell) => `${cell % 6 - left + 0.5},${Math.floor(cell / 6) - top + 0.5}`).join(" ")}
          fill="none" stroke="#ffc56b" strokeWidth=".24" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={path[0]! % 6 - left + 0.5} cy={Math.floor(path[0]! / 6) - top + 0.5} r=".21" fill="#fff0c7" />
      </svg>
    </div>
    <div className={styles.controls}>
      <button type="button" onClick={() => reset(level)}>Reset path</button>
      {!complete && learn && <button type="button" onClick={() => learn(() => {
        const prefix = pathRef.current.findIndex((cell, index) => cells[index] !== cell);
        if (prefix > 0) pathRef.current = pathRef.current.slice(0, prefix);
        visit(cells[pathRef.current.length]!);
      })}>Earn a clue</button>}
      {complete && <button type="button" onClick={() => reset(level + 1)}>Next level →</button>}
    </div>
    <p className={styles.hint} role="status">{complete ? "Path complete!" : "Drag from the glowing starting square to fill every square in one line."}</p>
  </div>;
}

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
  const capacity = level === 0 ? 2 : 4;
  const complete = waterSolved(tubes, capacity);

  function select(index: number) {
    if (complete) return;
    if (selected === null) {
      if (tubes[index]!.length) setSelected(index);
      setMessage("");
      return;
    }
    setSelected(null);
    if (selected === index) return;
    const next = pourWater(tubes, selected, index, capacity);
    if (!next) { setMessage("Pour into an empty tube or onto the same color."); return; }
    setHistory([...history, tubes]);
    setTubes(next);
    if (waterSolved(next, capacity)) {
      const score = arcade ? (level + 1) * 10 : Math.min(100, (level + 1) * 10);
      onScore(score);
      if (level === 12) onEnd(score);
    }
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
        aria-label={`Tube ${index + 1}: ${tube.map((color) => LIQUIDS[color]![1]).join(", ") || "empty"}`}
        onClick={() => select(index)}>
        {tube.map((color, slot) => <span key={slot} style={{ backgroundColor: LIQUIDS[color]![0], height: `${92 / capacity}%` }} />)}
      </button>)}
    </div>
    <div className={styles.controls}>
      <button type="button" disabled={!history.length || complete} onClick={() => { setTubes(history.at(-1)!); setHistory(history.slice(0, -1)); setSelected(null); setMessage(""); }}>Undo</button>
      <button type="button" onClick={() => reset(level)}>Restart</button>
      {!complete && learn && <button type="button" onClick={() => learn(() => {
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
