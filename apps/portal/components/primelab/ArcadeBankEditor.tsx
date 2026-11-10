"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Card, Field, Input, Select, Textarea } from "@duga/ui";
import { api } from "@/lib/client/api";
import { ARCADE_GAMES, arcadeHelp, MAX_ARCADE_QUESTIONS, type ArcadeGame, type ArcadeQuestion } from "@/lib/arcade";

type Bank = { classGroupId: string; kind: ArcadeGame; seconds: number; questions: ArcadeQuestion[] };
type Setup = { classes: { id: string; name: string; level: { name: string } }[]; banks: Bank[] };
const emptyQuestion = (): ArcadeQuestion => ({ question: "", options: ["", ""], correctIndex: 0 });

export default function ArcadeBankEditor() {
  const [setup, setSetup] = useState<Setup>();
  const [group, setGroup] = useState("");
  const [kind, setKind] = useState<ArcadeGame>("blocks");
  const [seconds, setSeconds] = useState(10);
  const [questions, setQuestions] = useState<ArcadeQuestion[]>([]);
  const [status, setStatus] = useState<{ text: string; ok: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    api<Setup>("arcade/setup").then((result) => {
      setSetup(result);
      setGroup(result.classes[0]?.id ?? "");
    }).catch((error: Error) => setStatus({ text: error.message, ok: false }));
  }, []);
  useEffect(() => {
    const saved = setup?.banks.find((bank) => bank.classGroupId === group && bank.kind === kind);
    setQuestions(saved?.questions ?? []);
    setSeconds(saved?.seconds ?? 10);
  }, [setup, group, kind]);

  function update(index: number, row: ArcadeQuestion) {
    setQuestions((current) => current.map((question, i) => i === index ? row : question));
  }

  async function save() {
    setSaving(true);
    setStatus(null);
    try {
      await api("arcade/saveBank", { method: "POST", body: { classGroupId: group, kind, seconds, questions } });
      setSetup((current) => current && ({
        ...current,
        banks: [...current.banks.filter((bank) => bank.classGroupId !== group || bank.kind !== kind), { classGroupId: group, kind, seconds, questions }],
      }));
      setStatus({ text: questions.length ? `${questions.length} questions saved for ${ARCADE_GAMES[kind]}.` : "Question bank cleared.", ok: true });
    } catch (error) {
      setStatus({ text: (error as Error).message, ok: false });
    } finally {
      setSaving(false);
    }
  }

  const help = arcadeHelp(kind);
  return <Card title="Game questions">
    <p>Set multiple-choice questions for the class. Students must answer every question in time to earn a hint or a retry. Each use in the same round doubles the number needed.</p>
    {status && <Alert tone={status.ok ? "success" : "danger"}>{status.text}</Alert>}
    {setup && !setup.classes.length && <p>No classes are assigned to you.</p>}
    {setup && !!setup.classes.length && <>
      <div className="duga-form-grid">
        <Field label="Class"><Select value={group} disabled={saving} onChange={(event) => { setGroup(event.target.value); setStatus(null); }}>
          {setup.classes.map((item) => <option key={item.id} value={item.id}>{item.level.name} {item.name}</option>)}
        </Select></Field>
        <Field label="Game"><Select value={kind} disabled={saving} onChange={(event) => { setKind(event.target.value as ArcadeGame); setStatus(null); }}>
          {Object.entries(ARCADE_GAMES).filter(([key]) => key !== "tic").map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </Select></Field>
        <Field label="Seconds per question"><Input type="number" min={5} max={120} value={seconds} onChange={(event) => setSeconds(Number(event.target.value))} /></Field>
      </div>
      <p>{help && `First reward: ${help.count} correct answers. Next: ${help.count * 2}.`}</p>
      <fieldset disabled={saving} style={{ display: "grid", gap: 12, border: 0, padding: 0, minWidth: 0 }}>
        {questions.map((row, index) => <fieldset key={index} style={{ display: "grid", gap: 8, minWidth: 0 }}>
          <legend>Question {index + 1}</legend>
          <Textarea aria-label={`Question ${index + 1}`} rows={2} maxLength={500} value={row.question} onChange={(event) => update(index, { ...row, question: event.target.value })} />
          {row.options.map((option, optionIndex) => <Input key={optionIndex} aria-label={`Choice ${optionIndex + 1}`} maxLength={200}
            value={option} onChange={(event) => update(index, { ...row, options: row.options.map((value, i) => i === optionIndex ? event.target.value : value) })} />)}
          <Field label="Correct choice"><Select value={String(row.correctIndex)} onChange={(event) => update(index, { ...row, correctIndex: Number(event.target.value) })}>
            {row.options.map((_, i) => <option key={i} value={i}>Choice {i + 1}</option>)}
          </Select></Field>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Button size="sm" variant="outline" disabled={row.options.length >= 4} onClick={() => update(index, { ...row, options: [...row.options, ""] })}>Add choice</Button>
            <Button size="sm" variant="outline" disabled={row.options.length <= 2} onClick={() => update(index, { ...row, options: row.options.slice(0, -1), correctIndex: Math.min(row.correctIndex, row.options.length - 2) })}>Remove last choice</Button>
            <Button size="sm" variant="danger" onClick={() => setQuestions((current) => current.filter((_, i) => i !== index))}>Remove question</Button>
          </div>
        </fieldset>)}
      </fieldset>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
        <Button variant="outline" disabled={saving || questions.length >= MAX_ARCADE_QUESTIONS} onClick={() => setQuestions((current) => [...current, emptyQuestion()])}>Add question</Button>
        <Button loading={saving} onClick={save}>Save question bank</Button>
      </div>
    </>}
  </Card>;
}
