export const ARCADE_GAMES = {
  blocks: "Block Combo", line: "One Line", tic: "Tic Tac Toe", fruit: "Fruit Merge",
  water: "Water Sort", sudoku: "Sudoku", slide: "Block Slide", chess: "Chess", scrabble: "Scrabble", royal: "Royal Tiles",
} as const;

export type ArcadeGame = keyof typeof ARCADE_GAMES;
export type ArcadeQuestion = { question: string; options: string[]; correctIndex: number };
export type ArcadePrompt = Omit<ArcadeQuestion, "correctIndex"> & { id: string; step: number; total: number; deadline: number };
export type ArcadeAssignment = { id: string; title: string; seconds: number; count: number; endsAt?: string | null; permit?: string; offlineQuestions?: ArcadeQuestion[] };

export const MAX_ARCADE_QUESTIONS = 100;
export const GUEST_ARCADE_SECONDS = 180;
export const ARCADE_HELP = {
  blocks: { count: 5, label: "Get a new set of blocks" },
  line: { count: 2, label: "Reveal the next square" },
  fruit: { count: 4, label: "Remove two fruits" },
  water: { count: 2, label: "Add an empty tube" },
  sudoku: { count: 2, label: "Reveal a number" },
  slide: { count: 3, label: "Clear the top two rows" },
  chess: { count: 2, label: "Show a suggested move" },
  scrabble: { count: 2, label: "Show a possible word" },
  royal: { count: 3, label: "Earn five more moves" },
} satisfies Partial<Record<ArcadeGame, { count: number; label: string }>>;

export function isArcadeGame(value: unknown): value is ArcadeGame {
  return typeof value === "string" && Object.hasOwn(ARCADE_GAMES, value);
}

export function arcadeHelp(kind: ArcadeGame) {
  return kind === "tic" ? null : ARCADE_HELP[kind];
}

export function arcadeQuestionCount(kind: ArcadeGame, uses: number) {
  const help = arcadeHelp(kind);
  return help ? Math.min(MAX_ARCADE_QUESTIONS, help.count * 2 ** Math.max(0, Math.min(uses, 10))) : 0;
}
