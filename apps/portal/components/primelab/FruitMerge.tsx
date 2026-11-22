"use client";

import { useEffect, useRef, useState } from "react";
import type { RoundProps } from "./BlockGames";
import { randomIndex } from "./puzzles";
import styles from "./PrimeLab.module.css";

const WIDTH = 360;
const HEIGHT = 420;
const DROP_Y = 27;
const FRUIT = [
  { name: "Blueberry", radius: 11, color: "#5385ef", light: "#a9c9ff" },
  { name: "Raspberry", radius: 15, color: "#df4381", light: "#ff9ac2" },
  { name: "Mandarin", radius: 19, color: "#f17232", light: "#ffc987" },
  { name: "Lime", radius: 23, color: "#88ad28", light: "#cdea74" },
  { name: "Peach", radius: 29, color: "#e97091", light: "#ffd4df" },
  { name: "Orange", radius: 36, color: "#e68b1c", light: "#ffdc69" },
  { name: "Apple", radius: 43, color: "#d95039", light: "#ffa85b" },
  { name: "Dragon fruit", radius: 49, color: "#d74891", light: "#ff98c4" },
  { name: "Pear", radius: 56, color: "#a47c43", light: "#ecbf82" },
  { name: "Pineapple", radius: 64, color: "#db9c22", light: "#ffde5e" },
  { name: "Watermelon", radius: 73, color: "#428a47", light: "#a8d76b" },
] as const;

type Fruit = { id: number; tier: number; x: number; y: number; vx: number; vy: number; age: number };

function confine(item: Fruit) {
  const radius = FRUIT[item.tier]!.radius;
  if (item.x < radius || item.x > WIDTH - radius) {
    item.x = Math.max(radius, Math.min(WIDTH - radius, item.x));
    item.vx *= -0.22;
  }
  if (item.y > HEIGHT - radius) {
    item.y = HEIGHT - radius;
    item.vy *= item.vy > 25 ? -0.13 : 0;
    item.vx *= 0.92;
  }
}

function advance(fruits: Fruit[], dt: number, allocateId: () => number) {
  let points = 0;
  for (const item of fruits) {
    item.age += dt;
    item.vy += 650 * dt;
    item.vx *= 0.99;
    item.x += item.vx * dt;
    item.y += item.vy * dt;
    confine(item);
  }

  for (let iteration = 0; iteration < 4; iteration++) {
    pairs: for (let i = 0; i < fruits.length; i++) {
      const left = fruits[i]!;
      for (let j = i + 1; j < fruits.length; j++) {
        const right = fruits[j]!;
        const leftRadius = FRUIT[left.tier]!.radius, rightRadius = FRUIT[right.tier]!.radius;
        const distance = Math.hypot(right.x - left.x, right.y - left.y);
        const overlap = leftRadius + rightRadius - distance;
        if (overlap <= 0) continue;
        if (left.tier === right.tier && left.age > 0.07 && right.age > 0.07) {
          fruits.splice(j, 1);
          fruits.splice(i--, 1);
          const tier = left.tier + 1;
          points += tier * tier * 10;
          if (tier < FRUIT.length) fruits.push({
            id: allocateId(), tier, x: (left.x + right.x) / 2, y: (left.y + right.y) / 2,
            vx: (left.vx + right.vx) / 2, vy: (left.vy + right.vy) / 2, age: 0,
          });
          continue pairs;
        }
        const nx = distance < 0.01 ? 1 : (right.x - left.x) / distance;
        const ny = distance < 0.01 ? 0 : (right.y - left.y) / distance;
        const leftWeight = rightRadius ** 2 / (leftRadius ** 2 + rightRadius ** 2);
        const rightWeight = 1 - leftWeight;
        left.x -= nx * overlap * leftWeight;
        left.y -= ny * overlap * leftWeight;
        right.x += nx * overlap * rightWeight;
        right.y += ny * overlap * rightWeight;
        const closing = (left.vx - right.vx) * nx + (left.vy - right.vy) * ny;
        if (closing > 0) {
          left.vx -= closing * nx * leftWeight;
          left.vy -= closing * ny * leftWeight;
          right.vx += closing * nx * rightWeight;
          right.vy += closing * ny * rightWeight;
        }
      }
    }
    for (const item of fruits) confine(item);
  }
  return points;
}

function FruitFace({ tier, id }: { tier: number; id: string }) {
  const fruit = FRUIT[tier]!;
  return <>
    <defs><radialGradient id={id} cx="30%" cy="21%" r="78%"><stop stopColor={fruit.light} /><stop offset=".8" stopColor={fruit.color} /><stop offset="1" stopColor={fruit.color} stopOpacity=".91" /></radialGradient></defs>
    <circle r="47" fill={`url(#${id})`} stroke={fruit.color} strokeWidth="3" />
    {tier >= 2 && <path d="M4 -34 Q1 -54 24 -49 Q22 -33 4 -34" fill="#4c8b45" />}
    {tier === 10 && [-25, -12, 12, 25].map((offset) => <path key={offset} d={`M${offset * 0.67} -36 Q${offset * 1.5} 0 ${offset * 0.67} 36`} fill="none" stroke="#347742" opacity=".55" strokeWidth="4" />)}
    {tier % 4 === 3 ? <path d="M-19 5q5-8 10 0m18 0q5-8 10 0" stroke="#37263b" strokeWidth="3" fill="none" strokeLinecap="round" /> :
      <><ellipse cx="-13" cy="2" rx="4" ry="5" fill="#37263b" /><ellipse cx="13" cy="2" rx="4" ry="5" fill="#37263b" />
      <circle cx="-12" cy="0" r="1.4" fill="#fff8dd" /><circle cx="14" cy="0" r="1.4" fill="#fff8dd" /></>}
    <path d={tier % 3 === 1 ? "M-6 10 Q0 21 6 10 Z" : "M-5 10 Q0 16 5 10"} stroke="#37263b" strokeWidth="2.8" fill={tier % 3 === 1 ? "#b94a57" : "none"} strokeLinecap="round" />
    <ellipse cx="-22" cy="9" rx="5" ry="3" fill="#ffadad" opacity=".65" /><ellipse cx="22" cy="9" rx="5" ry="3" fill="#ffadad" opacity=".65" />
  </>;
}

export function FruitMerge({ onScore, onEnd, learn, arcade, paused }: RoundProps) {
  const [tier, setTier] = useState(() => randomIndex(4));
  const [next, setNext] = useState(() => randomIndex(4));
  const [x, setX] = useState(WIDTH / 2);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(0);
  const [combo, setCombo] = useState(0);
  useEffect(() => { try { setBest(Number(localStorage.getItem("fruit-device-best")) || 0); } catch {} }, []);
  useEffect(() => { if (score > best) { setBest(score); try { localStorage.setItem("fruit-device-best", String(score)); } catch {} } }, [score, best]);
  const [display, setDisplay] = useState<Fruit[]>([]);
  const [blocked, setBlocked] = useState(false);
  const [bombReady, setBombReady] = useState(false);
  const fruits = useRef<Fruit[]>([]);
  const lastDrop = useRef(-Infinity);
  const nextId = useRef(1);
  const total = useRef(0);
  const ended = useRef(false);
  const waiting = useRef(false);
  const callbacks = useRef({ onScore, onEnd, learn, arcade, paused });

  useEffect(() => { callbacks.current = { onScore, onEnd, learn, arcade, paused }; }, [onScore, onEnd, learn, arcade, paused]);
  useEffect(() => {
    let request: number;
    let previous = 0, overflow = 0, sinceRender = 0;
    function frame(now: number) {
      const dt = previous ? Math.min(0.032, (now - previous) / 1000) : 0;
      previous = now;
      sinceRender += dt;
      if (waiting.current || callbacks.current.paused) {
        overflow = 0;
        request = window.requestAnimationFrame(frame);
        return;
      }
      if (fruits.current.length) {
        const points = advance(fruits.current, dt, () => nextId.current++);
        if (points) {
          total.current += points;
          setScore(total.current);
          setCombo(points);
          callbacks.current.onScore(callbacks.current.arcade ? total.current : Math.min(100, Math.round(total.current / 20)));
        }
        const danger = fruits.current.some((item) => item.age > 1 && item.y - FRUIT[item.tier]!.radius < 48 && Math.abs(item.vy) < 30);
        overflow = danger ? overflow + dt : 0;
        if (sinceRender >= 0.025) {
          setDisplay(fruits.current.map((item) => ({ ...item })));
          sinceRender = 0;
        }
        if (overflow >= 1.4) {
          if (callbacks.current.learn) {
            waiting.current = true;
            setBlocked(true);
          } else {
            ended.current = true;
            callbacks.current.onEnd(callbacks.current.arcade ? total.current : Math.min(100, Math.round(total.current / 20)));
            return;
          }
        }
      }
      request = window.requestAnimationFrame(frame);
    }
    request = window.requestAnimationFrame(frame);
    return () => window.cancelAnimationFrame(request);
  }, []);

  function limit(position: number) {
    const radius = FRUIT[tier]!.radius;
    return Math.min(WIDTH - radius, Math.max(radius, position));
  }

  function drop(position: number) {
    const now = performance.now();
    if (ended.current || waiting.current || now - lastDrop.current < 360) return;
    lastDrop.current = now;
    fruits.current.push({ id: nextId.current++, tier, x: limit(position), y: DROP_Y, vx: 0, vy: 0, age: 0 });
    setX(limit(position));
    setTier(next);
    setNext(randomIndex(4));
  }

  return <div className={styles.frame} data-game="fruit">
    <div className={styles.fruitHud}>
      <div><span>Score<strong>{score}</strong></span><span>All-time<strong>{best}</strong></span></div>
      <div className={styles.nextFruit}>
        <svg viewBox="-52 -52 104 104" aria-hidden="true"><FruitFace tier={next} id="fruit-next" /></svg>
        <span>Next<strong>{FRUIT[next]!.name}</strong></span>
      </div>
    </div>
    <div className={styles.controls}>
      {learn && <><button type="button" disabled={paused || blocked || bombReady} onClick={() => learn(() => { setTier(next); setNext(tier); })}>⇄ Earn swap</button><button type="button" disabled={paused || bombReady || !display.length} onClick={() => learn(() => setBombReady(true))}>💣 Earn bomb</button></>}
      {combo > 0 && <span role="status">+{combo}</span>}
    </div>
    <svg className={styles.fruitBin} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`Fruit container. Ready to drop ${FRUIT[tier]!.name}.`}
      onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
      onPointerMove={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        if (!bombReady) setX(limit((event.clientX - rect.left) * WIDTH / rect.width));
      }}
      onPointerUp={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        if (paused) return;
        if (bombReady) {
          const targetX = (event.clientX - rect.left) * WIDTH / rect.width;
          const targetY = (event.clientY - rect.top) * HEIGHT / rect.height;
          const closest = [...fruits.current].sort((a, b) => Math.hypot(a.x - targetX, a.y - targetY) - Math.hypot(b.x - targetX, b.y - targetY))[0];
          if (!closest) return;
          const victims = [...fruits.current].sort((a, b) => Math.hypot(a.x - closest.x, a.y - closest.y) - Math.hypot(b.x - closest.x, b.y - closest.y)).slice(0, 2);
          fruits.current = fruits.current.filter(item => !victims.includes(item));
          waiting.current = false;
          setBlocked(false);
          setBombReady(false);
          setDisplay([...fruits.current]);
          return;
        }
        drop((event.clientX - rect.left) * WIDTH / rect.width);
      }}>
      <line x1="0" x2={WIDTH} y1="48" y2="48" stroke="#ae5e49" strokeDasharray="5 6" opacity=".4" />
      <line x1={limit(x)} x2={limit(x)} y1="45" y2={HEIGHT} stroke="#ae5e49" strokeDasharray="2 9" opacity=".48" />
      {display.map((item) => <g key={item.id} transform={`translate(${item.x},${item.y}) scale(${FRUIT[item.tier]!.radius / 50})`}><FruitFace tier={item.tier} id={`fruit-${item.id}`} /></g>)}
      <g transform={`translate(${limit(x)},${DROP_Y}) scale(${FRUIT[tier]!.radius / 50})`}><FruitFace tier={tier} id="fruit-preview" /></g>
    </svg>
    <svg className={styles.fruitSequence} viewBox="0 0 352 34" aria-label="Fruit progression">
      {FRUIT.map((fruit, index) => <g key={fruit.name} transform={`translate(${16 + index * 32} 17) scale(${.20 + index * .006})`}>
        <FruitFace tier={index} id={`fruit-rank-${index}`} />
      </g>)}
    </svg>
    <div className={styles.controls}>
      <button type="button" aria-label="Aim left" onClick={() => setX(limit(x - 19))}>←</button>
      <button type="button" disabled={blocked || paused || bombReady} onClick={() => drop(x)}>Drop {FRUIT[tier]!.name}</button>
      <button type="button" aria-label="Aim right" onClick={() => setX(limit(x + 19))}>→</button>
    </div>
    <div className={styles.controls}>
      {blocked && <span>The container is full. Earn a bomb above to clear some space.</span>}
    </div>
    {bombReady && <p className={styles.hint} role="status">Bomb earned! Tap the fruits you want to clear.</p>}
    {!blocked && !bombReady && <p className={styles.hint}>Drop matching fruits together to grow them. Keep the pile below the line.</p>}
  </div>;
}
