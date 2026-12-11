"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { PageHeader, Card, Alert, Badge, Button, Field, Select, Spinner, Textarea } from "@duga/ui";
import { api } from "@/lib/client/api";
import { parseCsv } from "@/lib/client/csv";
import { useSection } from "@/components/SectionContext";
import "./teacher-score-entry.css";

interface ResultComponent { name: string; category: "CA" | "EXAM"; max: number; order: number }
interface TermOption { id: string; name: string; status: string; session: { name: string } }
interface ScoreRow {
  studentId: string;
  name: string;
  admissionNumber: string | null;
  teacherRemark: string | null;
  scores: Record<string, number | null>;
  blocked?: boolean;
  blockedReason?: string | null;
}
interface ScoreSheet {
  termId: string;
  showTeacherRemarks: boolean;
  classSubject: { id: string; subject: string; class: string };
  config: { caCap: number; examCap: number; components: ResultComponent[] };
  submitted: boolean;
  lockedComponents: string[];
  rows: ScoreRow[];
}
type SaveState = "idle" | "saving" | "saved" | "error";

function totalFor(row: ScoreRow, components: ResultComponent[], cap: number) {
  return Math.min(cap, components.reduce((sum, component) => sum + (typeof row.scores[component.name] === "number" ? Math.min(component.max, Math.max(0, row.scores[component.name]!)) : 0), 0));
}

export default function TeacherSubjectScorePage() {
  const params = useParams<{ classSubjectId: string }>();
  const classSubjectId = Array.isArray(params.classSubjectId) ? params.classSubjectId[0] : params.classSubjectId;
  const router = useRouter();
  const { section } = useSection();
  const [terms, setTerms] = useState<TermOption[]>([]);
  const [termId, setTermId] = useState("");
  const [sheet, setSheet] = useState<ScoreSheet | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const lastSaved = useRef<ScoreSheet | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const loadSheet = useCallback(async (selectedTerm: string) => {
    if (!classSubjectId || !selectedTerm) return;
    setLoading(true);
    setError(null);
    setSheet(null);
    try {
      const response = await api<ScoreSheet>("results/entrySheet?view=teaching", { method: "POST", body: { classSubjectId, termId: selectedTerm } });
      const next = {
        ...response,
        rows: [...response.rows].sort((a, b) =>
          a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) ||
          (a.admissionNumber ?? "").localeCompare(b.admissionNumber ?? "", undefined, { numeric: true, sensitivity: "base" }),
        ),
      };
      setSheet(next);
      setTermId(next.termId);
      lastSaved.current = next;
      setSaveState("idle");
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setLoading(false);
    }
  }, [classSubjectId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api<{ role: string; isTeachingUser?: boolean; terms?: TermOption[]; activeTermId?: string }>("results?view=teaching")
      .then((data) => {
        if (cancelled) return;
        const availableTerms = data.terms ?? [];
        setTerms(availableTerms);
        if (data.role !== "TEACHER" && !data.isTeachingUser) throw new Error("This score sheet is for the assigned subject teacher.");
        const initialTerm = data.activeTermId ?? availableTerms[0]?.id ?? "";
        setTermId(initialTerm);
        if (initialTerm) void loadSheet(initialTerm);
        else setLoading(false);
      })
      .catch((cause) => { if (!cancelled) { setError((cause as Error).message); setLoading(false); } });
    return () => { cancelled = true; if (timer.current) clearTimeout(timer.current); };
  }, [section, classSubjectId, loadSheet]);

  const persist = useCallback((snapshot: ScoreSheet) => {
    const save = async () => {
      await api("results/saveScores?view=teaching", {
        method: "POST",
        loading: false,
        body: {
          classSubjectId: snapshot.classSubject.id,
          termId: snapshot.termId,
          rows: snapshot.rows.map((row) => ({ studentId: row.studentId, scores: row.scores, teacherRemark: snapshot.showTeacherRemarks ? row.teacherRemark ?? "" : undefined })),
        },
      });
      lastSaved.current = snapshot;
    };
    const next = queue.current.catch(() => undefined).then(save);
    queue.current = next;
    return next;
  }, []);

  useEffect(() => {
    if (!sheet || sheet.submitted || sheet.rows === lastSaved.current?.rows) return;
    if (timer.current) clearTimeout(timer.current);
    const snapshot = sheet;
    timer.current = setTimeout(() => {
      setSaveState("saving");
      void persist(snapshot).then(() => setSaveState("saved")).catch((cause) => {
        setSaveState("error");
        setError((cause as Error).message || "Scores could not be saved. Check your connection and retry.");
      });
    }, 1200);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [sheet, persist]);

  async function saveNow(): Promise<boolean> {
    if (!sheet || sheet.submitted) return true;
    if (timer.current) clearTimeout(timer.current);
    setSaving(true);
    setSaveState("saving");
    setError(null);
    try {
      await queue.current.catch(() => undefined);
      await persist(sheet);
      setSaveState("saved");
      return true;
    } catch (cause) {
      setSaveState("error");
      setError((cause as Error).message || "Scores could not be saved.");
      return false;
    } finally { setSaving(false); }
  }

  async function changeTerm(nextTermId: string) {
    if (sheet && !sheet.submitted && !(await saveNow())) return;
    await loadSheet(nextTermId);
  }

  function updateScore(studentId: string, componentName: string, value: string) {
    if (!sheet) return;
    const component = sheet.config.components.find((item) => item.name === componentName);
    if (!component) return;
    const score = value.trim() === "" ? null : Math.max(0, Math.min(component.max, Number(value)));
    setSheet({ ...sheet, rows: sheet.rows.map((row) => row.studentId === studentId ? { ...row, scores: { ...row.scores, [componentName]: Number.isFinite(score) ? score : null } } : row) });
  }

  function downloadTemplate() {
    if (!sheet) return;
    const encode = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
    const rows = [
      ["School score sheet v1", sheet.classSubject.id, sheet.termId, sheet.classSubject.subject, sheet.classSubject.class],
      ["Student ID", "Admission number", "Student name", ...sheet.config.components.map((component) => component.name), ...(sheet.showTeacherRemarks ? ["Teacher remark"] : [])],
      ...sheet.rows.map((row) => [row.studentId, row.admissionNumber, row.name, ...sheet.config.components.map(() => ""), ...(sheet.showTeacherRemarks ? [""] : [])]),
    ];
    const blob = new Blob(["\uFEFF", rows.map((row) => row.map(encode).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${sheet.classSubject.class} - ${sheet.classSubject.subject} - scores.csv`.replace(/[\\/:*?"<>|]/g, "-");
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function uploadTemplate(file: File) {
    if (!sheet) return;
    setError(null);
    try {
      if (file.size > 2_000_000) throw new Error("The score sheet must be under 2 MB.");
      const [identity, header, ...records] = parseCsv(await file.text());
      const expected = ["Student ID", "Admission number", "Student name", ...sheet.config.components.map((component) => component.name), ...(sheet.showTeacherRemarks ? ["Teacher remark"] : [])];
      if (identity?.[0] !== "School score sheet v1" || identity[1] !== sheet.classSubject.id || identity[2] !== sheet.termId || header?.length !== expected.length || expected.some((name, index) => header[index] !== name)) {
        throw new Error("This file does not match the selected class, subject, term or score columns. Download a fresh template.");
      }
      const roster = new Map(sheet.rows.map((row) => [row.studentId, row]));
      const seen = new Set<string>();
      const changed = new Map<string, Partial<ScoreRow>>();
      records.forEach(([id, , , ...cells], rowIndex) => {
        const existing = id ? roster.get(id) : undefined;
        if (!id || !existing || seen.has(id)) throw new Error(`Invalid or repeated student on CSV row ${rowIndex + 3}.`);
        seen.add(id);
        if (existing.blocked) return;
        const scores = { ...existing.scores };
        sheet.config.components.forEach((component, column) => {
          const cell = cells[column]?.trim();
          if (cell === undefined || cell === "" || sheet.lockedComponents.includes(component.name)) return;
          const score = Number(cell);
          if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(cell) || !Number.isFinite(score) || score > component.max) throw new Error(`${existing.name} — ${component.name} must be between 0 and ${component.max}.`);
          scores[component.name] = score;
        });
        changed.set(id, { scores, ...(sheet.showTeacherRemarks ? { teacherRemark: cells[sheet.config.components.length]?.trim() ?? "" } : {}) });
      });
      const next = { ...sheet, rows: sheet.rows.map((row) => ({ ...row, ...changed.get(row.studentId) })) };
      setSheet(next);
      await persist(next);
      setSaveState("saved");
    } catch (cause) { setError((cause as Error).message); }
  }

  const entered = sheet?.rows.filter((row) => Object.values(row.scores).some((score) => typeof score === "number")).length ?? 0;

  return (
    <div className="teacher-score-entry">
      <PageHeader
        title={sheet ? `${sheet.classSubject.subject} scores` : "Subject score entry"}
        subtitle={sheet ? sheet.classSubject.class : "Enter scores for the class and subject assigned to you."}
        actions={<Button variant="outline" style={{ whiteSpace: "nowrap", overflowWrap: "normal", wordBreak: "normal" }} onClick={() => router.push("/portal/teacher/subjects")}>Back to My Subjects</Button>}
      />
      {error && <Alert tone="danger">{error}</Alert>}
      {!loading && terms.length === 0 && <Alert tone="warning">No term is available. Ask an admin to set up the academic term first.</Alert>}
      {loading ? <Spinner size={28} /> : sheet ? (
        <>
          <Card title={`${sheet.classSubject.class} · ${sheet.classSubject.subject}`} style={{ marginBottom: 18 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 180px), 1fr))", alignItems: "end", gap: 12 }}>
              <Field label="Academic term">
                <Select value={termId} disabled={saving || loading} onChange={(event) => { void changeTerm(event.target.value); }}>
                  {terms.map((term) => <option key={term.id} value={term.id}>{term.name} · {term.session.name}</option>)}
                </Select>
              </Field>
              <div><Badge tone={saveState === "error" ? "danger" : saveState === "saved" ? "success" : "info"}>{saveState === "saving" ? "Saving scores…" : saveState === "saved" ? "Saved" : saveState === "error" ? "Save failed" : "Auto-save ready"}</Badge></div>
              <div><Badge tone="neutral">{entered} of {sheet.rows.length} students have scores</Badge></div>
            </div>
            {sheet.submitted && <Alert tone="info">Scores have been locked by the admin. Contact the admin if a correction is needed.</Alert>}
          </Card>

          <Card
            title="Student scores"
            actions={<div className="teacher-score-entry__actions">
              <Button size="sm" variant="outline" onClick={downloadTemplate}>Download CSV template</Button>
              {!sheet.submitted && <>
                <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()}>Upload completed CSV</Button>
                <input ref={fileRef} type="file" accept=".csv,text/csv" hidden onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (file) void uploadTemplate(file); }} />
                <Button size="sm" variant="accent" loading={saving} onClick={() => void saveNow()}>Save scores</Button>
              </>}
            </div>}
          >
            <p className="teacher-score-entry__hint">Scores save automatically. On a phone, swipe the score table horizontally. You can also download the CSV template, fill it offline, and upload it here.</p>
            <div className="teacher-score-entry__table-wrap">
              <table className="duga-table teacher-score-entry__table">
                <thead><tr><th>#</th><th>Student</th>{sheet.config.components.map((component) => <th key={component.name}>{component.name}<small> / {component.max}</small></th>)}<th>CA</th><th>Exam</th><th>Total</th>{sheet.showTeacherRemarks && <th>Teacher remark</th>}</tr></thead>
                <tbody>{sheet.rows.map((row, index) => (
                  <tr key={row.studentId}>
                    <td>{index + 1}</td>
                    <td className="teacher-score-entry__student"><strong>{row.name}</strong><small>{row.admissionNumber ?? "No admission number"}</small>{row.blocked && <Badge tone="danger">Entry blocked</Badge>}</td>
                    {sheet.config.components.map((component) => <td key={component.name}><input aria-label={`${component.name} score for ${row.name}`} type="number" min={0} max={component.max} step="any" disabled={sheet.submitted || row.blocked || sheet.lockedComponents.includes(component.name)} value={row.scores[component.name] ?? ""} onChange={(event) => updateScore(row.studentId, component.name, event.target.value)} /></td>)}
                    <td>{totalFor(row, sheet.config.components.filter((component) => component.category === "CA"), sheet.config.caCap)}</td>
                    <td>{totalFor(row, sheet.config.components.filter((component) => component.category === "EXAM"), sheet.config.examCap)}</td>
                    <td><strong>{totalFor(row, sheet.config.components, sheet.config.caCap + sheet.config.examCap)}</strong></td>
                    {sheet.showTeacherRemarks && <td><Textarea aria-label={`Teacher remark for ${row.name}`} rows={2} maxLength={500} disabled={sheet.submitted || row.blocked} value={row.teacherRemark ?? ""} onChange={(event) => setSheet((current) => current ? { ...current, rows: current.rows.map((item) => item.studentId === row.studentId ? { ...item, teacherRemark: event.target.value } : item) } : current)} /></td>}
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {sheet.rows.length === 0 && <Alert tone="info">No active students are enrolled in this class.</Alert>}
            <div className="teacher-score-entry__footer">Maximum CA: {sheet.config.caCap} · Maximum exam: {sheet.config.examCap}. Your active components: {sheet.config.components.filter((component) => !sheet.lockedComponents.includes(component.name)).map((component) => component.name).join(", ") || "none (locked)"}.</div>
          </Card>
        </>
      ) : !error && <Alert tone="warning">The score sheet could not be opened for this subject.</Alert>}
    </div>
  );
}
