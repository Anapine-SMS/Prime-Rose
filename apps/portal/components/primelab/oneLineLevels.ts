const SIDE = 6;
export const ONE_LINE_SIDE = SIDE;
export const ONE_LINE_LEVELS = 100;

const INTRO: readonly number[][] = [
  [6, 7, 8, 9],
  [0, 1, 2, 8, 14],
  [0, 6, 12, 13, 14, 8, 2],
  [0, 1, 2, 8, 7, 13, 14, 15],
];

export function oneLineAdjacent(left: number, right: number) {
  return Math.abs(Math.floor(left / SIDE) - Math.floor(right / SIDE)) + Math.abs(left % SIDE - right % SIDE) === 1;
}

const neighbors = Array.from({ length: SIDE * SIDE }, (_, cell) =>
  [cell - SIDE, cell + SIDE, cell - 1, cell + 1].filter((other) => other >= 0 && other < SIDE * SIDE && oneLineAdjacent(cell, other)));

export function oneLineShape(path: readonly number[]) {
  const transforms = Array.from({ length: 8 }, (_, transform) => {
    const points = path.map((cell) => {
      let x = cell % SIDE, y = Math.floor(cell / SIDE);
      if (transform & 1) [x, y] = [y, x];
      if (transform & 2) x = -x;
      if (transform & 4) y = -y;
      return { x, y };
    });
    const left = Math.min(...points.map((point) => point.x));
    const top = Math.min(...points.map((point) => point.y));
    return points.map(({ x, y }) => (y - top) * SIDE + x - left).sort((a, b) => a - b).join(",");
  });
  return transforms.sort()[0]!;
}

let seed = 0x6a27f0b5;
function nextInt(length: number) {
  seed ^= seed << 13;
  seed ^= seed >>> 17;
  seed ^= seed << 5;
  return (seed >>> 0) % length;
}

function generatePath(length: number) {
  const start = nextInt(SIDE * SIDE);
  const path = [start];
  const used = new Set(path);
  let tries = 0;

  function walk(cell: number): boolean {
    if (path.length === length) return true;
    if (++tries > 650) return false;
    const choices = [...neighbors[cell]!];
    for (let i = choices.length - 1; i > 0; i--) {
      const j = nextInt(i + 1);
      [choices[i], choices[j]] = [choices[j]!, choices[i]!];
    }
    for (const next of choices) {
      if (used.has(next)) continue;
      path.push(next);
      used.add(next);
      if (walk(next)) return true;
      path.pop();
      used.delete(next);
    }
    return false;
  }

  return walk(start) ? path : null;
}

const levels = [...INTRO];
const shapes = new Set(levels.map(oneLineShape));

export function oneLineLevel(index: number): readonly number[] {
  const target = Math.min(ONE_LINE_LEVELS - 1, Math.max(0, Math.trunc(index)));
  while (levels.length <= target) {
    const length = Math.min(27, 9 + Math.floor((levels.length - INTRO.length) / 5));
    let path: number[] | null = null;
    for (let attempt = 0; attempt < 1200; attempt++) {
      const candidate = generatePath(length + (attempt % 3));
      if (!candidate) continue;
      const shape = oneLineShape(candidate);
      if (shapes.has(shape)) continue;
      shapes.add(shape);
      path = candidate;
      break;
    }
    if (!path) throw new Error("Could not generate the next One Line puzzle.");
    levels.push(path);
  }
  return levels[target]!;
}

export function oneLineHint(layout: readonly number[], trail: readonly number[]) {
  const remaining = new Set(layout.filter((cell) => !trail.includes(cell)));
  let steps = 0;
  function canFinish(from: number): boolean {
    if (!remaining.size) return true;
    if (++steps > 16000) return false;
    const choices = neighbors[from]!.filter((cell) => remaining.has(cell));
    choices.sort((a, b) => neighbors[a]!.filter((cell) => remaining.has(cell)).length - neighbors[b]!.filter((cell) => remaining.has(cell)).length);
    for (const next of choices) {
      remaining.delete(next);
      const works = canFinish(next);
      remaining.add(next);
      if (works) return true;
    }
    return false;
  }

  for (const next of neighbors[trail.at(-1)!]!) {
    if (!remaining.delete(next)) continue;
    if (canFinish(next)) return [...trail, next];
    remaining.add(next);
  }
  const offRoute = trail.findIndex((cell, index) => layout[index] !== cell);
  return layout.slice(0, Math.max(1, offRoute < 0 ? trail.length : offRoute) + 1);
}
