"use client";

import { api } from "./api";
import { isArcadeGame, type ArcadeGame } from "@/lib/arcade";

const KEY = "prime-rose:pending-game-scores:v1";
type Pending = { studentId: string; kind: ArcadeGame; score: number; permit?: string; earnedAt?: number };
let syncing: Promise<void> | undefined;

export function pendingGameScores(): Pending[] {
  const raw = localStorage.getItem(KEY);
  if (!raw) return [];
  const rows: unknown = JSON.parse(raw);
  if (!Array.isArray(rows)) throw new Error("Saved game scores could not be read.");
  return rows.filter((row): row is Pending => !!row && typeof row.studentId === "string" &&
    isArcadeGame(row.kind) && Number.isInteger(row.score) && row.score >= 0 && row.score <= 1_000_000);
}

export function queueGameScore(studentId: string, kind: ArcadeGame, score: number, permit?: string, earnedAt = Date.now()) {
  const rows = pendingGameScores();
  const previous = rows.find(row => row.studentId === studentId && row.kind === kind);
  if (previous) { if (score > previous.score) Object.assign(previous, { score, permit, earnedAt }); }
  else rows.push({ studentId, kind, score, permit, earnedAt });
  localStorage.setItem(KEY, JSON.stringify(rows));
  window.dispatchEvent(new Event("arcade-score-queue"));
}

export function syncGameScores(): Promise<void> {
  if (syncing) return syncing;
  syncing = (async () => {
    if (!navigator.onLine || !pendingGameScores().length) return;
    const response = await fetch("/api/auth/me", { cache: "no-store" });
    if (!response.ok) return;
    const session = await response.json();
    const studentId = session.user?.studentId;
    if (!studentId) return;
    let firstError: unknown;
    for (const pending of pendingGameScores().filter(row => row.studentId === studentId)) {
      try { await api("arcade/saveScore", { method: "POST", loading: false, body: pending }); }
      catch (error) { firstError ??= error; continue; }
      const current = pendingGameScores().filter(row =>
        row.studentId !== studentId || row.kind !== pending.kind || row.score > pending.score);
      localStorage.setItem(KEY, JSON.stringify(current));
      window.dispatchEvent(new Event("arcade-scores-synced"));
    }
    if (firstError) throw firstError;
  })().finally(() => { syncing = undefined; });
  return syncing;
}
