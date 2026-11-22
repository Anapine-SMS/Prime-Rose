"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Card, Field, Input, Select, Textarea } from "@duga/ui";
import { api } from "@/lib/client/api";
import { ARCADE_GAMES, arcadeHelp, MAX_ARCADE_QUESTIONS, type ArcadeGame, type ArcadeQuestion } from "@/lib/arcade";

type Bank = { startsAt?: string; endsAt?: string | null; subjectId?: string | null; topic?: string | null; id: string; title: string; classIds: string[]; studentIds: string[]; kind: ArcadeGame; seconds: number; questions: ArcadeQuestion[] };
type Draft = Omit<Bank, "id"> & { id?: string };
type Setup = {
  subjects: { id: string; name: string }[];
  classes: { id: string; name: string; level: { name: string } }[];
  students: { id: string; currentClassGroupId: string | null; user: { firstName: string; lastName: string } }[];
  banks: Bank[];
};
const emptyQuestion = (): ArcadeQuestion => ({ question: "", options: ["", ""], correctIndex: 0 });
const newDraft = (): Draft => ({ title: "", classIds: [], studentIds: [], kind: "blocks", seconds: 10, questions: [], startsAt: new Date().toISOString(), endsAt: new Date(Date.now() + 2 * 86400000).toISOString() });
const toggle = (values: string[], id: string) => values.includes(id) ? values.filter((value) => value !== id) : [...values, id];

export default function ArcadeBankEditor() {
  const [setup, setSetup] = useState<Setup>();
  const [draft, setDraft] = useState<Draft>(newDraft);
  const [filterClass, setFilterClass] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<{ text: string; ok: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    api<Setup>("arcade/setup").then(setSetup).catch((error: Error) => setStatus({ text: error.message, ok: false }));
  }, []);

  function open(next: Draft) {
    setDraft(next);
    setFilterClass("");
    setSearch("");
    setStatus(null);
  }

  function update(index: number, row: ArcadeQuestion) {
    setDraft((current) => ({ ...current, questions: current.questions.map((question, i) => i === index ? row : question) }));
  }

  async function save() {
    setSaving(true);
    setStatus(null);
    try {
      const result = await api<{ id: string; saved: number }>("arcade/saveBank", { method: "POST", body: draft });
      const saved = { ...draft, id: result.id };
      setDraft(saved);
      setSetup((current) => current && ({ ...current, banks: [saved, ...current.banks.filter((bank) => bank.id !== result.id)] }));
      setStatus({ text: `${result.saved} questions assigned for ${ARCADE_GAMES[draft.kind]}.`, ok: true });
    } catch (error) {
      setStatus({ text: (error as Error).message, ok: false });
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!draft.id || !window.confirm(`Remove the assignment “${draft.title}”?`)) return;
    setSaving(true);
    try {
      await api("arcade/removeBank", { method: "POST", body: { id: draft.id } });
      setSetup((current) => current && ({ ...current, banks: current.banks.filter((bank) => bank.id !== draft.id) }));
      open(newDraft());
      setStatus({ text: "Question assignment removed.", ok: true });
    } catch (error) {
      setStatus({ text: (error as Error).message, ok: false });
    } finally {
      setSaving(false);
    }
  }

  const help = arcadeHelp(draft.kind);
  const classNames = new Map(setup?.classes.map((group) => [group.id, `${group.level.name} ${group.name}`]));
  const visibleStudents = setup?.students.filter(({ currentClassGroupId, user }) =>
    (!filterClass || currentClassGroupId === filterClass) && `${user.lastName} ${user.firstName} ${user.firstName} ${user.lastName}`.toLowerCase().includes(search.trim().toLowerCase())) ?? [];
  const recipientCount = draft.classIds.length + draft.studentIds.length;
  const canAssign = !!(setup?.classes.length || setup?.students.length);

  return <Card title="Game question assignments">
    <p>Choose a game, add questions, and assign them to whole classes, individual students, or a mix of both.</p>
    {status && <Alert tone={status.ok ? "success" : "danger"}>{status.text}</Alert>}
    {setup && !canAssign && <p>There are no students or classes you can assign to yet.</p>}
    {setup && canAssign && <fieldset disabled={saving} style={{ display: "grid", gap: 12, border: 0, padding: 0, minWidth: 0 }}>
      <div className="duga-form-grid">
        <Field label="Question assignments"><Select value={draft.id ?? ""} onChange={(event) => open(setup.banks.find((bank) => bank.id === event.target.value) ?? newDraft())}>
          <option value="">New assignment</option>
          {setup.banks.map((bank) => <option key={bank.id} value={bank.id}>{bank.title} · {ARCADE_GAMES[bank.kind]}</option>)}
        </Select></Field>
        <Field label="Subject"><Select value={draft.subjectId ?? ""} onChange={event => setDraft({ ...draft, subjectId: event.target.value })}><option value="">Choose subject</option>{setup.subjects.map(subject => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</Select></Field>
        <Field label="Topic"><Input value={draft.topic ?? ""} maxLength={200} onChange={event => setDraft({ ...draft, topic: event.target.value })} /></Field>
        <Field label="Assignment duration"><Select value="" onChange={event => { const days = Number(event.target.value); if (days) setDraft({ ...draft, startsAt: new Date().toISOString(), endsAt: new Date(Date.now() + days * 86400000).toISOString() }); }}><option value="">Set duration from now</option><option value="1">One day</option><option value="2">Two days</option><option value="7">One week</option></Select>{draft.endsAt && <small>Available until {new Date(draft.endsAt).toLocaleString()}</small>}</Field>
        <Field label="Assignment title"><Input value={draft.title} maxLength={120} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></Field>
        <Field label="Game"><Select value={draft.kind} onChange={(event) => setDraft({ ...draft, kind: event.target.value as ArcadeGame })}>
          {Object.entries(ARCADE_GAMES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </Select></Field>
        <Field label="Seconds per question"><Input type="number" min={5} max={120} value={draft.seconds} onChange={(event) => setDraft({ ...draft, seconds: Number(event.target.value) })} /></Field>
      </div>
      <fieldset style={{ minWidth: 0 }}>
        <legend>Whole classes</legend>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
          <Button size="sm" variant="outline" onClick={() => setDraft({ ...draft, classIds: setup.classes.map((group) => group.id) })}>Select all classes</Button>
          <Button size="sm" variant="outline" onClick={() => setDraft({ ...draft, classIds: [] })}>Clear classes</Button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,180px),1fr))", gap: 6 }}>
          {setup.classes.map((group) => <label key={group.id}><input type="checkbox" checked={draft.classIds.includes(group.id)}
            onChange={() => setDraft({ ...draft, classIds: toggle(draft.classIds, group.id) })} /> {classNames.get(group.id)}</label>)}
        </div>
      </fieldset>
      <fieldset style={{ minWidth: 0 }}>
        <legend>Individual students</legend>
        <div className="duga-form-grid">
          <Field label="Find students"><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by name" /></Field>
          <Field label="Filter roster by class"><Select value={filterClass} onChange={(event) => setFilterClass(event.target.value)}>
            <option value="">All available classes</option>
            {setup.classes.map((group) => <option key={group.id} value={group.id}>{classNames.get(group.id)}</option>)}
          </Select></Field>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "8px 0" }}>
          <Button size="sm" variant="outline" onClick={() => setDraft({ ...draft, studentIds: [...new Set([...draft.studentIds, ...visibleStudents.map((student) => student.id)])] })}>Select visible students</Button>
          <Button size="sm" variant="outline" onClick={() => setDraft({ ...draft, studentIds: [] })}>Clear students</Button>
        </div>
        <div style={{ maxHeight: 240, overflowY: "auto", display: "grid", gap: 6 }}>
          {visibleStudents.map(({ id, currentClassGroupId, user }) => <label key={id}>
            <input type="checkbox" checked={draft.studentIds.includes(id)} onChange={() => setDraft({ ...draft, studentIds: toggle(draft.studentIds, id) })} /> {user.lastName}, {user.firstName}
            {currentClassGroupId && classNames.get(currentClassGroupId) && <small> · {classNames.get(currentClassGroupId)}</small>}
          </label>)}
          {!visibleStudents.length && <p>No students match the current filter.</p>}
        </div>
      </fieldset>
      <p role="status">{draft.classIds.length} whole classes and {draft.studentIds.length} individual students selected. {help && `Add at least ${help.count} questions for the first reward.`}</p>
      {draft.questions.map((row, index) => <fieldset key={index} style={{ display: "grid", gap: 8, minWidth: 0 }}>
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
          <Button size="sm" variant="danger" onClick={() => setDraft({ ...draft, questions: draft.questions.filter((_, i) => i !== index) })}>Remove question</Button>
        </div>
      </fieldset>)}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <Button variant="outline" disabled={draft.questions.length >= MAX_ARCADE_QUESTIONS} onClick={() => setDraft({ ...draft, questions: [...draft.questions, emptyQuestion()] })}>Add question</Button>
        <Button loading={saving} disabled={!recipientCount || !draft.subjectId || !draft.topic?.trim() || !draft.endsAt || !draft.title.trim() || draft.questions.length < (help?.count ?? 0)} onClick={save}>Save and assign</Button>
        {draft.id && <Button variant="danger" onClick={remove}>Remove assignment</Button>}
      </div>
    </fieldset>}
  </Card>;
}
