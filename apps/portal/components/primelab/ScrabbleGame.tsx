"use client";

import { useEffect, useRef, useState } from "react";
import type { RoomView, MatchAction } from "@/lib/arcade-match";
import type { RoundProps } from "./BlockGames";
import { CENTER, findWord, newBag, premium, scorePlay, type Placed, type Tile } from "./scrabble";
import styles from "./PrimeLab.module.css";

let words: Promise<{ dictionary: Set<string>; short: string[] }> | undefined;
function lexicon() {
  return words ??= import("an-array-of-english-words/index.json").then(({ default: list }) => {
    const dictionary = new Set(list.filter((word) => /^[a-z]{2,15}$/.test(word)).map((word) => word.toUpperCase()));
    const short = [...dictionary].filter((word) => word.length === 2);
    const common = "CAT DOG HOUSE BOOK PLAY TRAIN SCHOOL GAME TREE TABLE CHAIR READ MATH CLASS NOTE APPLE PEAR WATER WAVE ROAD RAIN SUN SKY WIN TOP TIP RUN SIT SET TAP PAT BAT RAT RAN FAN VAN MAN MAP PAN CUP CUT PUT HAT HOT POT PET WET BED RED NET GET LET MET MEN TEN CAN CAR BAR FAR FOR FUR FUN FIN PIN PEN HEN END NEW NOW OWN ROW BOW SAW LAW LOW WHO WHY HOW TWO ONE DAY SAY BAY PAY WAY LAY MAY BOY TOY JOY GYM ZIP ZOO OIL SEA TEA EAT ART EAR ARE ACE ACT BAT BOX FOX WAX MAX MIX FIX SIX AXE YES YET TEACH LEARN STONE TONE STAR STOP START SCORE WORD RING KING QUEEN LION BIRD FISH WIND MOON LIGHT NIGHT FACE RACE CAKE LAKE MAKE TAKE NAME MATE DATE GATE LATE COLD GOLD BOLD HOLD HOME SOME COME TIME LIME DIME LINE FINE NINE MINE MORE CORE SORE ROSE POSE NOSE LOSE HOSE HORN CORN BORN TURN BURN BARN HARM FARM ARM AIM AIR HAIR FAIR PAIR TAIL MAIL NAIL SAIL FAIL PALE SALE MALE TALE TILE FILE MILE PILE CUTE MUTE TUNE JUNE JUMP LUMP PUMP BUMP DUMP CAMP LAMP DAMP HAND SAND LAND BAND BEND LEND SEND TEND TENT WENT RENT CENT REST BEST TEST NEST WEST EAST EASY FAST LAST PAST CAST COST LOST POST MOST HOST COAT BOAT GOAT OATS SOUP SOAP SHOP STOP PLOT SLOT SPOT SHOT SOIL FOIL BOIL COIN JOIN".split(" ");
    return { dictionary, short: [...common, ...short].filter((word) => dictionary.has(word)) };
  });
}

type Match = {
  board: Map<number, Tile>; bag: Tile[]; racks: [Tile[], Tile[]]; scores: [number, number];
  turn: 0 | 1; passes: number; message: string;
};

function start(): Match {
  const bag = newBag();
  return { board: new Map(), racks: [bag.splice(0, 7), bag.splice(0, 7)], bag, scores: [0, 0], turn: 0, passes: 0, message: "Cover the star with your first word." };
}

export default function ScrabbleGame({ onScore, onEnd, learn, paused, remote }: RoundProps & { remote?: { room: RoomView; onAction: (action: MatchAction) => void } }) {
  const [localMatch, setMatch] = useState(start);
  const view = remote?.room.scrabble;
  const side = remote?.room.side ?? 0;
  const match: Match = view ? { board: new Map(view.board.map(tile => [tile.cell, tile])), bag: Array.from({ length: view.bagCount }, () => ({ letter: "?", points: 0 })), racks: side === 0 ? [view.rack, []] : [[], view.rack], scores: view.scores, turn: side, passes: 0, message: view.message } : localMatch;
  useEffect(() => { setPending([]); setSelected(null); setHint([]); }, [remote?.room.revision]);
  const [mode, setMode] = useState("computer");
  const [pending, setPending] = useState<Placed[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [blank, setBlank] = useState("A");
  const [words, setWords] = useState<Awaited<ReturnType<typeof lexicon>>>();
  const [notice, setNotice] = useState("");
  const [hint, setHint] = useState<number[]>([]);
  const drag = useRef<number | null>(null);
  const thinking = remote ? remote.room.turn !== side : mode === "computer" && match.turn === 1;

  useEffect(() => {
    lexicon().then(setWords).catch(() => setNotice("Could not load the English word list."));
  }, []);

  function finishTurn(played: readonly Placed[], points: number, message: string, exchange = false) {
    if (paused || thinking) return;
    if (remote) { remote.onAction(played.length ? { type: "word", tiles: played.map(tile => ({ cell: tile.cell, rack: tile.rack!, letter: tile.letter })) } : { type: exchange ? "swap" : "pass" }); return; }
    const board = new Map(match.board);
    for (const tile of played) board.set(tile.cell, tile);
    const bag = [...match.bag];
    const racks: [Tile[], Tile[]] = [[...match.racks[0]], [...match.racks[1]]];
    if (exchange && bag.length >= 7) {
      const old = racks[match.turn];
      racks[match.turn] = bag.splice(0, old.length);
      for (const tile of old) bag.splice(Math.floor(Math.random() * (bag.length + 1)), 0, tile);
    } else {
      const used = new Set(played.map((tile) => tile.rack));
      const rack = racks[match.turn].filter((_, index) => !used.has(index));
      racks[match.turn] = [...rack, ...bag.splice(0, 7 - rack.length)];
    }
    const scores: [number, number] = [...match.scores];
    scores[match.turn] += points;
    const passes = played.length ? 0 : match.passes + 1;
    const over = passes >= 6 || (bag.length === 0 && racks[match.turn].length === 0);
    if (over) {
      const deductions = racks.map((rack) => rack.reduce((sum, tile) => sum + tile.points, 0));
      scores[0] = Math.max(0, scores[0] - deductions[0]! + (racks[0].length ? 0 : deductions[1]!));
      scores[1] = Math.max(0, scores[1] - deductions[1]! + (racks[1].length ? 0 : deductions[0]!));
    }
    setMatch({ board, bag, racks, scores, turn: match.turn === 0 ? 1 : 0, passes, message });
    setPending([]); setHint([]); setSelected(null); setNotice("");
    onScore(scores[0]);
    if (over) onEnd(scores[0]);
  }

  useEffect(() => {
    if (!thinking || !words || paused || remote) return;
    const timer = window.setTimeout(() => {
      const play = findWord(match.board, match.racks[1], words.dictionary, words.short);
      if (play) finishTurn(play.placed, play.score, `Computer played ${play.words.join(", ")} for ${play.score} points.`);
      else finishTurn([], 0, match.bag.length >= 7 ? "Computer swapped tiles." : "Computer passed.", true);
    }, 400);
    return () => window.clearTimeout(timer);
  });

  function place(cell: number, index = selected) {
    if (paused || thinking || match.board.has(cell)) return;
    if (pending.some((tile) => tile.cell === cell)) {
      setPending(pending.filter((tile) => tile.cell !== cell));
      return;
    }
    if (index === null) return;
    const tile = match.racks[match.turn][index];
    if (!tile || pending.some((item) => item.rack === index)) return;
    setPending([...pending, { ...tile, letter: tile.letter === "?" ? blank : tile.letter, rack: index, cell }]);
    setSelected(null); setHint([]); setNotice("");
  }

  function submit() {
    if (!words) return;
    const result = scorePlay(match.board, pending, words.dictionary);
    if ("error" in result && result.error) setNotice(result.error);
    else if (result.words) finishTurn(pending, result.score, `Played ${result.words.join(", ")} for ${result.score} points.`);
  }

  return <div className={styles.frame} data-game="scrabble">
    <div className={styles.scrabbleScore}>
      <strong>{remote ? remote.room.hostName : mode === "computer" ? "You" : "Player 1"} <b>{match.scores[0]}</b></strong>
      <strong>{remote ? remote.room.guestName ?? "Friend" : mode === "computer" ? "Computer" : "Player 2"} <b>{match.scores[1]}</b></strong>
    </div>
    <p className={styles.hint} role="status">{thinking ? remote ? "Waiting for the other player…" : "Computer is thinking…" : notice || match.message}</p>
    <div className={styles.scrabbleBoard}>
      {Array.from({ length: 225 }, (_, cell) => {
        const tile = match.board.get(cell) ?? pending.find((item) => item.cell === cell);
        const bonus = premium(cell);
        return <button type="button" key={cell} data-square={cell} data-bonus={bonus || undefined}
          data-tile={!!tile || undefined} data-hint={hint.includes(cell) || undefined}
          aria-label={`Row ${Math.floor(cell / 15) + 1}, column ${cell % 15 + 1}: ${tile?.letter ?? bonus ?? "empty"}`}
          onClick={() => place(cell)}>{tile ? <>{tile.letter}<small>{tile.points}</small></> : cell === CENTER ? "★" : bonus}</button>;
      })}
    </div>
    <div className={styles.scrabbleRack} aria-label="Your letter tiles">
      {match.racks[match.turn].map((tile, index) => <button type="button" key={index}
        disabled={paused || thinking || pending.some((item) => item.rack === index)} aria-pressed={selected === index}
        aria-label={`${tile.letter === "?" ? "Blank" : tile.letter}, ${tile.points} points`}
        onClick={() => setSelected(selected === index ? null : index)}
        onPointerDown={(event) => { drag.current = index; event.currentTarget.setPointerCapture(event.pointerId); }}
        onPointerCancel={() => { drag.current = null; }}
        onPointerUp={(event) => {
          const cell = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-square]");
          if (cell && drag.current === index) place(Number(cell.dataset.square), index);
          drag.current = null;
        }}>{tile.letter}<small>{tile.points}</small></button>)}
    </div>
    {selected !== null && match.racks[match.turn][selected]?.letter === "?" && <label>Blank stands for{" "}
      <select value={blank} onChange={(event) => setBlank(event.target.value)}>{[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((letter) => <option key={letter}>{letter}</option>)}</select>
    </label>}
    <div className={styles.controls}>
      <button type="button" disabled={thinking || !words || !pending.length} onClick={submit}>Submit</button>
      <button type="button" disabled={thinking || !pending.length} onClick={() => { setPending([]); setSelected(null); }}>Recall</button>
      <button type="button" disabled={thinking || match.bag.length < 7} onClick={() => finishTurn([], 0, "Tiles swapped.", true)}>Swap</button>
      <button type="button" disabled={thinking} onClick={() => finishTurn([], 0, "Turn passed.")}>Pass</button>
      {learn && <button type="button" disabled={thinking || !words} onClick={() => learn(() => {
        const move = words && findWord(match.board, match.racks[match.turn], words.dictionary, words.short);
        setHint(move?.placed.map((tile) => tile.cell) ?? []);
        setNotice(move ? `Try ${move.words[0]} on the highlighted squares.` : "No word found from this rack. Try swapping.");
      })}>Earn a word hint</button>}
    </div>
    {!remote && <div className={styles.controls}><label>Opponent{" "}<select value={mode} onChange={(event) => {
      setMode(event.target.value); setMatch(start()); setPending([]); setSelected(null); setHint([]); setNotice(""); onScore(0);
    }}><option value="computer">Computer</option><option value="two">Local two-player</option></select></label><span>{match.bag.length} tiles left</span></div>}
  </div>;
}
