"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { BlockCombo, BlockSlide } from "./primelab/BlockGames";
import { Sudoku, TicTacToe, WaterSort } from "./primelab/LogicGames";
import { OneLine } from "./primelab/OneLine";
import { FruitMerge } from "./primelab/FruitMerge";
import ChessGame from "./primelab/ChessGame";
import ScrabbleGame from "./primelab/ScrabbleGame";
import RoyalTiles from "./primelab/RoyalTiles";
import { GameCover } from "./primelab/GameCover";
import ArcadeChallengePanel from "./primelab/ArcadeChallengePanel";
import { api } from "@/lib/client/api";
import { arcadeHelp, type ArcadeAssignment, type ArcadeGame } from "@/lib/arcade";
import styles from "./primelab/PrimeLab.module.css";

const GAMES = {
  blocks: { title: "Block Combo", description: "Fit pieces and clear full lines.", Board: BlockCombo },
  line: { title: "One Line", description: "Fill a shape with one continuous path.", Board: OneLine },
  tic: { title: "Tic Tac Toe", description: "Play against the computer or a friend.", Board: TicTacToe },
  fruit: { title: "Fruit Merge", description: "Drop matching fruits to grow them.", Board: FruitMerge },
  water: { title: "Water Sort", description: "Sort the colors into separate tubes.", Board: WaterSort },
  sudoku: { title: "Sudoku", description: "Solve a six-by-six number grid.", Board: Sudoku },
  slide: { title: "Block Slide", description: "Slide blocks before the board fills.", Board: BlockSlide },
  chess: { title: "Chess", description: "Play a beginner opponent or share the board.", Board: ChessGame },
  scrabble: { title: "Scrabble", description: "Build words and play for bonus squares.", Board: ScrabbleGame },
  royal: { title: "Royal Tiles", description: "Swap pieces, set off cascades and clear the level goal.", Board: RoyalTiles },
} satisfies Record<ArcadeGame, { title: string; description: string; Board: typeof ChessGame }>;
export type GameKind = ArcadeGame;
const gameKinds = Object.keys(GAMES) as GameKind[];

export function recommendedGameFor(category: string, seed: string): GameKind {
  const choices: GameKind[] = category === "MATH" ? ["sudoku", "slide", "blocks"] : category === "MEMORY" ? ["line", "water"] : gameKinds;
  let hash = 0;
  for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return choices[hash % choices.length]!;
}

export function formatClock(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${(seconds % 60).toString().padStart(2, "0")}`;
}

export function ButtonDuga({
  children,
  onClick,
  disabled,
  variant,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  variant?: "ghost";
}) {
  const base: CSSProperties = {
    padding: "8px 14px",
    borderRadius: 10,
    border: "1px solid var(--duga-primary)",
    background: variant === "ghost" ? "#fff" : "var(--duga-primary)",
    color: variant === "ghost" ? "var(--duga-primary)" : "#fff",
    fontWeight: 700,
    fontSize: 13,
    cursor: disabled ? "default" : "pointer",
    opacity: disabled ? 0.5 : 1,
    fontFamily: "inherit",
  };
  return <button type="button" onClick={onClick} disabled={disabled} style={base}>{children}</button>;
}

export function PrimeLabCatalog({ onChoose }: { onChoose: (kind: GameKind) => void }) {
  return <div className={styles.catalog}>
    {gameKinds.map((kind) => {
      const game = GAMES[kind];
      return <button type="button" key={kind} className={styles.tile} onClick={() => onChoose(kind)}>
        <div className={styles.cover}><GameCover kind={kind} /></div>
        <div className={styles.tileCaption}><strong>{game.title}</strong><small>{game.description}</small></div>
      </button>;
    })}
  </div>;
}

export function PrimeLabShelf({ onChoose }: { onChoose: (kind: GameKind) => void }) {
  return <section className={styles.shelf} aria-labelledby="primelab-title">
    <h2 id="primelab-title">Prime Rules Games</h2>
    <p>Pick a game to play.</p>
    <PrimeLabCatalog onChoose={onChoose} />
  </section>;
}

export function FunGameLauncher({
  initialKind,
  preview,
  onFinish,
  durationMinutes,
  freePlay = false,
  student = false,
  guestDeadline,
  progressKey,
}: {
  initialKind?: GameKind;
  preview?: boolean;
  onFinish: (score: number) => void;
  durationMinutes?: number;
  freePlay?: boolean;
  student?: boolean;
  guestDeadline?: number;
  progressKey?: string;
}) {
  const [kind, setKind] = useState<GameKind | null>(initialKind ?? null);
  const [result, setResult] = useState<number | null>(null);
  const [roundKey, setRoundKey] = useState(0);
  const [remaining, setRemaining] = useState(guestDeadline ? Math.max(0, Math.ceil((guestDeadline - Date.now()) / 1000)) :
    !preview && durationMinutes && durationMinutes > 0 ? durationMinutes * 60 : null);
  const [expiresAt] = useState(guestDeadline ?? (remaining === null ? null : Date.now() + remaining * 1000));
  const score = useRef(0);
  const ended = useRef(false);
  const [current, setCurrent] = useState(0);
  const [personal, setPersonal] = useState<Record<string, number>>({});
  const [overall, setOverall] = useState<Record<string, number>>({});
  const [notice, setNotice] = useState("");
  const [rankings, setRankings] = useState<{ name: string; score: number; you: boolean }[] | null>(null);
  const [loadingRanks, setLoadingRanks] = useState(false);
  const [menu, setMenu] = useState(false);
  const [assigned, setAssigned] = useState<{ kind: GameKind; entries: ArcadeAssignment[]; error?: string }>();
  const [challenge, setChallenge] = useState<{ reward: () => void; fail?: () => void } | null>(null);
  const [uses, setUses] = useState(0);
  const round = useRef("");
  const pendingScore = useRef<{ kind: GameKind; score: number } | null>(null);

  useEffect(() => {
    if (!freePlay || guestDeadline) return;
    api<{ personal: Record<string, number>; overall: Record<string, number> }>("arcade/scores", { loading: false }).then((scores) => {
      setPersonal((local) => Object.fromEntries(Object.keys({ ...scores.personal, ...local }).map((key) => [key, Math.max(local[key] ?? 0, scores.personal[key] ?? 0)])));
      setOverall(scores.overall);
    }).catch((error: Error) => setNotice(error.message));
  }, [freePlay, guestDeadline]);

  useEffect(() => {
    if (!student || !kind || !arcadeHelp(kind)) return;
    let current = true;
    api<ArcadeAssignment[]>("arcade/assignments", { query: { kind }, loading: false }).then((entries) => {
      if (current) setAssigned({ kind, entries });
    }).catch((error: Error) => {
      if (current) setAssigned({ kind, entries: [], error: error.message });
    });
    return () => { current = false; };
  }, [student, kind]);

  useEffect(() => () => {
    const pending = pendingScore.current;
    if (pending) void api("arcade/saveScore", { method: "POST", body: pending, loading: false }).catch(() => {});
  }, []);

  function saveScore() {
    const pending = pendingScore.current;
    if (!pending) return;
    pendingScore.current = null;
    void api("arcade/saveScore", { method: "POST", body: pending, loading: false }).catch((error: Error) => {
      if (!pendingScore.current) pendingScore.current = pending;
      setNotice(`Score could not be saved: ${error.message}`);
    });
  }

  function record(points: number) {
    const value = Math.max(0, Math.min(freePlay ? 1_000_000 : 100, Math.round(points)));
    score.current = value;
    if (!freePlay || !kind) return;
    setCurrent(value);
    if (value > (personal[kind] ?? 0)) {
      setPersonal((scores) => ({ ...scores, [kind]: Math.max(scores[kind] ?? 0, value) }));
      if (student) {
        pendingScore.current = { kind, score: Math.max(pendingScore.current?.kind === kind ? pendingScore.current.score : 0, value) };
        setOverall((scores) => ({ ...scores, [kind]: Math.max(scores[kind] ?? 0, value) }));
      }
    }
  }

  function end(points: number) {
    if (ended.current) return;
    ended.current = true;
    record(points);
    setResult(score.current);
    setChallenge(null);
    saveScore();
  }

  useEffect(() => {
    if (expiresAt === null) return;
    const update = () => {
      const seconds = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) {
        ended.current = true;
        setResult((current) => current ?? score.current);
        setChallenge(null);
      }
    };
    const interval = window.setInterval(update, 500);
    const expiry = window.setTimeout(update, Math.max(0, expiresAt - Date.now()));
    return () => { window.clearInterval(interval); window.clearTimeout(expiry); };
  }, [expiresAt]);

  function start(next: GameKind | null) {
    if (remaining === 0) return;
    saveScore();
    ended.current = false;
    score.current = 0;
    round.current = "";
    setCurrent(0);
    setUses(0);
    setChallenge(null);
    setNotice("");
    setRankings(null);
    setMenu(false);
    setKind(next);
    setResult(null);
    setRoundKey((current) => current + 1);
  }

  const game = kind ? GAMES[kind] : null;
  const Board = game?.Board;
  const learn = student && freePlay && kind && arcadeHelp(kind) ? (reward: () => void, fail?: () => void) => {
    if (!round.current) round.current = crypto.randomUUID();
    setNotice("");
    setChallenge({ reward, fail });
  } : undefined;

  return <div className={styles.shell} data-arcade={kind ?? undefined} data-free-play={freePlay || undefined}>
    <div className={styles.shellHeader}>
      {game && freePlay && !guestDeadline && <button type="button" className={styles.gameIcon} aria-label="Back to games"
        onClick={() => { saveScore(); onFinish(score.current); }}>‹</button>}
      {game && !freePlay && <ButtonDuga variant="ghost" disabled={remaining === 0 || !!challenge} onClick={() => start(null)}>← All games</ButtonDuga>}
      {!game && <strong>Choose a game</strong>}
      {game && <strong>{game.title}</strong>}
      {remaining !== null && <span aria-label="Time remaining">{formatClock(remaining)}</span>}
      {freePlay && kind && !challenge && <button type="button" className={styles.gameIcon} aria-label="Game settings"
        aria-expanded={menu} onClick={() => setMenu(!menu)}>⚙</button>}
    </div>
    {menu && kind && !challenge && <div className={styles.gameMenu}>
      {!guestDeadline && <ButtonDuga variant="ghost" onClick={async () => {
        const url = new URL(`/play/game/${kind}`, window.location.origin).href;
        try { await navigator.clipboard.writeText(url); setNotice("Game link copied."); }
        catch { setNotice(url); }
      }}>Share game</ButtonDuga>}
      {result === null && <ButtonDuga variant="ghost" onClick={() => start(kind)}>Restart</ButtonDuga>}
      {result === null && <ButtonDuga variant="ghost" onClick={() => end(score.current)}>End round</ButtonDuga>}
    </div>}
    {freePlay && kind && <div className={styles.scoreStrip} aria-live="off">
      <span>Current <strong>{current}</strong></span>
      <span>Your best <strong>{personal[kind] ?? 0}</strong></span>
      {!guestDeadline && <button type="button" disabled={loadingRanks || !!challenge}
        aria-expanded={!!rankings} aria-label={rankings ? "Hide school rankings" : "School rankings"} onClick={async () => {
        if (rankings) { setRankings(null); return; }
        setLoadingRanks(true);
        try { setRankings(await api("arcade/rankings", { query: { kind }, loading: false })); }
        catch (error) { setNotice((error as Error).message); }
        finally { setLoadingRanks(false); }
      }}>{loadingRanks ? "Loading…" : "School best"} <strong>{overall[kind] ?? 0}</strong></button>}
    </div>}
    {!challenge && rankings && <section className={styles.challenge} aria-label="School rankings">
      {rankings.length ? <ol>{rankings.map((entry, index) =>
        <li key={index}>{entry.you ? "You" : entry.name} · {entry.score.toLocaleString()}</li>)}</ol> : <p>No scores for this game yet.</p>}
    </section>}
    {notice && <p className={styles.gameNotice} role="status">{notice}</p>}
    {student && kind && arcadeHelp(kind) && assigned?.kind === kind && !challenge && (
      <details className={styles.assignments}>
        <summary>Assigned questions ({assigned.entries.length})</summary>
        {assigned.error ? <p role="alert">{assigned.error}</p> : assigned.entries.length ?
          <ul>{assigned.entries.map((entry) => <li key={entry.id}>{entry.title} · {entry.count} questions · {entry.seconds}s each</li>)}</ul> :
          <p>Your teacher hasn’t assigned questions for this game yet.</p>}
      </details>
    )}
    {result !== null ? <div className={styles.result}>
      <h3>{remaining === 0 ? "Time’s up" : "Round complete"}</h3>
      <p><strong>{result}</strong>{!freePlay && " / 100"}</p>
      <div className={styles.controls}>
        {game && <ButtonDuga onClick={() => start(kind)} disabled={remaining === 0}>Play again</ButtonDuga>}
        <ButtonDuga onClick={() => { saveScore(); onFinish(result); }}>{guestDeadline && !remaining ? "Continue to school options" : freePlay ? "Close game" : preview ? "Close preview" : "Finish & record score"}</ButtonDuga>
      </div>
    </div> : Board ? <>
      <div hidden={!!challenge}><Board key={roundKey} onScore={record} onEnd={end} learn={learn} arcade={freePlay} paused={!!challenge} progressKey={progressKey} /></div>
      {challenge && kind && <ArcadeChallengePanel kind={kind} round={round.current} use={uses} assignments={assigned?.kind === kind ? assigned.entries : []}
        onWin={() => { setUses((value) => value + 1); setChallenge(null); challenge.reward(); }}
        onFail={() => { setChallenge(null); setNotice("The challenge ended before all answers were correct."); if (challenge.fail) challenge.fail(); else end(score.current); }}
        onCancel={(message) => { setChallenge(null); setNotice(message); }} />}
      {!freePlay && <div className={styles.controls} hidden={!!challenge} style={challenge ? { display: "none" } : undefined}>
        <ButtonDuga variant="ghost" onClick={() => start(kind)}>Restart</ButtonDuga>
        <ButtonDuga variant="ghost" onClick={() => end(score.current)}>End round</ButtonDuga>
      </div>}
    </> : <PrimeLabCatalog onChoose={start} />}
  </div>;
}
