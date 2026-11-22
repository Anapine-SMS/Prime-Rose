"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client/api";
import { arcadeHelp, arcadeQuestionCount, type ArcadeAssignment, type ArcadeGame, type ArcadePrompt } from "@/lib/arcade";
import styles from "./PrimeLab.module.css";

export default function ArcadeChallengePanel({ kind, round, use, assignments, onWin, onFail, onCancel, request, localOnly }: {
  kind: ArcadeGame; round: string; use: number; onWin: (proof?: string) => void; onFail: () => void; onCancel: (message: string) => void;
  assignments: ArcadeAssignment[]; localOnly?: boolean; request?: (action: "start" | "answer", body: Record<string, unknown>) => Promise<unknown>;
}) {
  const offline = useRef<{ questions: NonNullable<ArcadeAssignment["offlineQuestions"]>; step: number; seconds: number } | null>(null);
  const [prompt, setPrompt] = useState<ArcadePrompt>();
  const [seconds, setSeconds] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [started, setStarted] = useState(false);
  const [chosen, setChosen] = useState("");
  const total = arcadeQuestionCount(kind, use);
  const eligible = assignments.filter((assignment) => assignment.count > 0);
  const assignmentId = chosen || eligible[0]?.id;
  const fail = useRef(onFail);
  useEffect(() => { fail.current = onFail; }, [onFail]);

  function show(next: ArcadePrompt) {
    setSeconds(Math.max(0, Math.ceil((next.deadline - Date.now()) / 1000)));
    setPrompt(next);
  }

  async function start() {
    setSending(true);
    setError("");
    try {
      const assignment = eligible.find(entry => entry.id === assignmentId);
      if ((localOnly || !navigator.onLine) && !request && assignment?.offlineQuestions) {
        const questions = [...assignment.offlineQuestions];
        for (let i = questions.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [questions[i], questions[j]] = [questions[j]!, questions[i]!]; }
        offline.current = { questions: Array.from({ length: total }, (_, i) => questions[i % questions.length]!), step: 0, seconds: assignment.seconds };
        setStarted(true);
        show({ id: "offline", step: 0, total, deadline: Date.now() + assignment.seconds * 1000, question: questions[0]!.question, options: questions[0]!.options });
        return;
      }
      const next = request ? await request("start", { assignmentId }) as ArcadePrompt | null : await api<ArcadePrompt | null>("arcade/challenge", { method: "POST", body: { kind, round, use, assignmentId }, loading: false });
      if (!next) { onCancel("This challenge was already completed."); return; }
      setStarted(true);
      show(next);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  useEffect(() => {
    if (!prompt) return;
    const update = () => setSeconds(Math.max(0, Math.ceil((prompt.deadline - Date.now()) / 1000)));
    const timer = window.setInterval(update, 150);
    return () => window.clearInterval(timer);
  }, [prompt]);

  async function answer(choice: number) {
    if (!prompt || sending || seconds <= 0) return;
    setSending(true);
    setError("");
    try {
      const local = offline.current;
      if (local) {
        const question = local.questions[local.step];
        if (!question || Date.now() > prompt.deadline || choice !== question.correctIndex) { onFail(); return; }
        local.step++;
        const next = local.questions[local.step];
        if (!next) onWin();
        else show({ id: "offline", step: local.step, total: local.questions.length, deadline: Date.now() + local.seconds * 1000, question: next.question, options: next.options });
        return;
      }
      const result = request ? await request("answer", { id: prompt.id, step: prompt.step, choice }) as { correct: boolean; next: ArcadePrompt | null } : await api<{ correct: boolean; next: ArcadePrompt | null }>("arcade/answer", {
        method: "POST", body: { id: prompt.id, step: prompt.step, choice }, loading: false,
      });
      if (!result.correct) onFail();
      else if (result.next) show(result.next);
      else onWin(prompt.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  }

  const expired = !!prompt && !seconds && !sending;
  useEffect(() => {
    if (expired) fail.current();
  }, [expired]);
  return <section className={styles.challenge} aria-label="Teacher challenge">
    <h3>{arcadeHelp(kind)?.label}</h3>
    {error && <p role="alert">{error}</p>}
    {prompt ? <>
      <div className={styles.challengeTop}><strong>Question {prompt.step + 1} of {prompt.total}</strong><span role="timer">{seconds}s</span></div>
      <p>{prompt.question}</p>
      {expired ? <button type="button" onClick={onFail}>Time’s up · end round</button> : prompt.options.map((option, index) =>
        <button type="button" key={index} disabled={sending} onClick={() => answer(index)}>{option}</button>)}
    </> : <>
      <p>Answer {total} teacher-set questions. Each question has its own timer.</p>
      {eligible.length > 0 ? <label>Question assignment{" "}
        <select value={assignmentId} disabled={sending} onChange={(event) => setChosen(event.target.value)}>
          {eligible.map((assignment) => <option key={assignment.id} value={assignment.id}>{assignment.title} · {assignment.seconds}s per question</option>)}
        </select>
      </label> : <p>{assignments.length ? `None of your assignments has ${total} questions for this reward.` : "Your teacher hasn’t assigned questions for this game yet."}</p>}
      <button type="button" disabled={sending || !assignmentId} onClick={start}>{sending ? "Loading…" : "Start questions"}</button>
    </>}
    {!expired && <button type="button" disabled={sending} onClick={() => started ? onFail() : onCancel("")}>{started ? "End round" : "Back to game"}</button>}
  </section>;
}
