"use client";

import { useEffect, useState } from "react";
import { PageHeader, Card, Badge, Table, Alert, Spinner, EmptyState, Button, Icon, Modal, Field, Input, Select } from "@duga/ui";
import { api } from "@/lib/client/api";

interface CalendarEvent {
  id: string;
  title: string;
  type: "HOLIDAY" | "MIDTERM_BREAK" | "ASSESSMENT_WINDOW" | "GENERIC";
  startDate: string;
  endDate: string;
  appliesToSection: string | null;
  targetType: "ASSIGNMENT" | "TEST" | "CBT" | "RESULTS" | null;
  term: { id: string; name: string } | null;
}

interface TermOption {
  id: string;
  name: string;
  termNumber: number;
  sessionId: string;
  startDate: string | null;
  endDate: string | null;
  status: string;
  session: { name: string; createdAt: string };
}

interface CalendarData {
  role: string;
  events: CalendarEvent[];
  terms: TermOption[];
  statsTermId: string | null;
  daysOpened: { daysOpened: number; sessionsPerDay: number } | null;
}

const TYPE_LABEL: Record<CalendarEvent["type"], string> = {
  HOLIDAY: "Holiday",
  MIDTERM_BREAK: "Midterm break",
  ASSESSMENT_WINDOW: "Assessment window",
  GENERIC: "Event",
};

const TYPE_TONE: Record<CalendarEvent["type"], "success" | "warning" | "info" | "neutral"> = {
  HOLIDAY: "success",
  MIDTERM_BREAK: "warning",
  ASSESSMENT_WINDOW: "info",
  GENERIC: "neutral",
};

function fmt(d: string) {
  return new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export default function CalendarPage() {
  const [data, setData] = useState<CalendarData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [termDatesOpen, setTermDatesOpen] = useState(false);
  const [termDatesTarget, setTermDatesTarget] = useState<TermOption | null>(null);
  const [termDatesForm, setTermDatesForm] = useState({ startDate: "", endDate: "", resumptionDate: "" });
  const [termDatesSaving, setTermDatesSaving] = useState(false);
  const [termDatesError, setTermDatesError] = useState<string | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const d = await api<CalendarData>("calendar");
      setData(d);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const canManage = data?.role === "OWNER" || data?.role === "ADMIN";

  function openCreate() {
    setEditId(null);
    setForm({ type: "GENERIC" });
    setSaveError(null);
    setOpen(true);
  }

  function openEdit(ev: CalendarEvent) {
    setEditId(ev.id);
    setForm({
      title: ev.title,
      type: ev.type,
      startDate: ev.startDate.slice(0, 10),
      endDate: ev.endDate.slice(0, 10),
      termId: ev.term?.id ?? "",
      appliesToSection: ev.appliesToSection ?? "",
      targetType: ev.targetType ?? "",
    });
    setSaveError(null);
    setOpen(true);
  }

  function nextTermFor(term: TermOption): TermOption | undefined {
    const terms = data?.terms ?? [];
    if (term.termNumber < 3) {
      return terms.find((candidate) => candidate.sessionId === term.sessionId && candidate.termNumber === term.termNumber + 1);
    }
    const laterSessions = [...new Map(terms
      .filter((candidate) => new Date(candidate.session.createdAt).getTime() > new Date(term.session.createdAt).getTime())
      .map((candidate) => [candidate.sessionId, candidate.session])).values()]
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    const nextSession = laterSessions[0];
    return nextSession ? terms.find((candidate) => candidate.sessionId !== term.sessionId && candidate.session.name === nextSession.name && candidate.termNumber === 1) : undefined;
  }

  function openTermDates(term: TermOption) {
    const next = nextTermFor(term);
    setTermDatesTarget(term);
    setTermDatesForm({
      startDate: term.startDate?.slice(0, 10) ?? "",
      endDate: term.endDate?.slice(0, 10) ?? "",
      resumptionDate: next?.startDate?.slice(0, 10) ?? "",
    });
    setTermDatesError(null);
    setTermDatesOpen(true);
  }

  async function saveTermDates() {
    if (!termDatesTarget) return;
    setTermDatesSaving(true);
    setTermDatesError(null);
    try {
      await api("calendar/saveTermDates", {
        method: "POST",
        body: { termId: termDatesTarget.id, ...termDatesForm },
      });
      setTermDatesOpen(false);
      await load();
    } catch (e) {
      setTermDatesError((e as Error).message);
    } finally {
      setTermDatesSaving(false);
    }
  }

  async function save() {
    setSaving(true);
    setSaveError(null);
    try {
      const body = {
        title: form.title,
        type: form.type,
        startDate: form.startDate,
        endDate: form.endDate,
        termId: form.termId || undefined,
        appliesToSection: form.appliesToSection || undefined,
        targetType: form.type === "ASSESSMENT_WINDOW" ? form.targetType || undefined : undefined,
      };
      if (editId) await api(`calendar/${editId}`, { method: "PATCH", body });
      else await api("calendar", { method: "POST", body });
      setOpen(false);
      await load();
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function remove(ev: CalendarEvent) {
    if (!confirm(`Delete "${ev.title}"?`)) return;
    try {
      await api(`calendar/${ev.id}`, { method: "DELETE" });
      await load();
    } catch (e) {
      alert((e as Error).message);
    }
  }

  if (error) return <Alert tone="danger">{error}</Alert>;

  return (
    <div>
      <PageHeader
        title="School Calendar"
        subtitle={canManage ? "Term dates, holidays and assessment windows." : "Upcoming term dates, holidays and assessment windows."}
        actions={canManage ? <Button onClick={openCreate}><Icon name="plus" size={16} /> Add event</Button> : undefined}
      />

      {!loading && data?.daysOpened && (
        <Card style={{ marginBottom: 18 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
            <div style={{ fontWeight: 700, fontSize: 24 }}>{data.daysOpened.daysOpened}</div>
            <div style={{ fontSize: 13.5, color: "var(--duga-muted)" }}>
              times school has opened this term, school-wide
              {data.daysOpened.sessionsPerDay === 2 && " (morning + afternoon counted separately)"}
            </div>
          </div>
          <div style={{ fontSize: 12, color: "var(--duga-muted)", marginTop: 4 }}>
            Counts school-day weekdays that aren&apos;t a declared holiday and had attendance actually recorded — a day
            nobody took attendance on is never counted.
          </div>
        </Card>
      )}

      {!loading && data && (
        <Card title="Term schedule" style={{ marginBottom: 18 }}>
          {data.terms.length ? (
            <Table headers={["Term", "Session", "Term dates", "Next resumption", "Status", ...(canManage ? [""] : [])]}>
              {data.terms.map((term) => {
                const next = nextTermFor(term);
                return (
                  <tr key={term.id}>
                    <td>{term.name}</td>
                    <td>{term.session.name}</td>
                    <td>{term.startDate && term.endDate ? `${fmt(term.startDate)} – ${fmt(term.endDate)}` : "Not set"}</td>
                    <td>{next?.startDate ? `${next.name}: ${fmt(next.startDate)}` : "Not set"}</td>
                    <td><Badge tone={term.status === "ACTIVE" ? "success" : "neutral"}>{term.status}</Badge></td>
                    {canManage && <td><Button size="sm" variant="outline" onClick={() => openTermDates(term)}>Edit dates</Button></td>}
                  </tr>
                );
              })}
            </Table>
          ) : (
            <EmptyState title="No terms set up" hint="Add an academic term in School Settings, then set its dates here." />
          )}
          {canManage && <p style={{ margin: "10px 0 0", color: "var(--duga-muted)", fontSize: 12.5 }}>A term activates automatically on its start date. The next term’s start date is used as the resumption date on report cards.</p>}
        </Card>
      )}

      {loading ? (
        <Spinner size={28} />
      ) : !data?.events.length ? (
        <EmptyState title="No calendar events yet" hint={canManage ? "Add a holiday, break or assessment window to get started." : "Check back later."} />
      ) : (
        <Card>
          <Table headers={["Event", "Type", "Dates", "Section", "Term", canManage ? "" : undefined].filter(Boolean) as string[]}>
            {data.events.map((ev) => (
              <tr key={ev.id}>
                <td>
                  {ev.title}
                  {ev.type === "ASSESSMENT_WINDOW" && ev.targetType && (
                    <div style={{ fontSize: 12, color: "var(--duga-muted)" }}>Gates: {ev.targetType}</div>
                  )}
                </td>
                <td><Badge tone={TYPE_TONE[ev.type]}>{TYPE_LABEL[ev.type]}</Badge></td>
                <td>{fmt(ev.startDate)} – {fmt(ev.endDate)}</td>
                <td>{ev.appliesToSection ?? "All sections"}</td>
                <td>{ev.term?.name ?? "—"}</td>
                {canManage && (
                  <td>
                    <div style={{ display: "flex", gap: 8 }}>
                      <Button size="sm" variant="ghost" onClick={() => openEdit(ev)}>Edit</Button>
                      <Button size="sm" variant="danger" onClick={() => remove(ev)}>Delete</Button>
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </Table>
        </Card>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title={editId ? "Edit calendar event" : "Add calendar event"}>
        {saveError && <Alert tone="danger">{saveError}</Alert>}
        <Field label="Title">
          <Input value={form.title ?? ""} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. Mid-term break" />
        </Field>
        <Field label="Type">
          <Select value={form.type ?? "GENERIC"} onChange={(e) => setForm({ ...form, type: e.target.value })}>
            <option value="GENERIC">Event</option>
            <option value="HOLIDAY">Holiday</option>
            <option value="MIDTERM_BREAK">Midterm break</option>
            <option value="ASSESSMENT_WINDOW">Assessment window (locks submissions outside it)</option>
          </Select>
        </Field>
        {form.type === "ASSESSMENT_WINDOW" && (
          <Field label="Gates">
            <Select value={form.targetType ?? ""} onChange={(e) => setForm({ ...form, targetType: e.target.value })}>
              <option value="">Choose what this window gates…</option>
              <option value="ASSIGNMENT">Assignment submissions</option>
              <option value="CBT">CBT / test submissions</option>
              <option value="RESULTS">Teacher results entry</option>
            </Select>
          </Field>
        )}
        <div style={{ display: "flex", gap: 12 }}>
          <Field label="Start date">
            <Input type="date" value={form.startDate ?? ""} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
          </Field>
          <Field label="End date">
            <Input type="date" value={form.endDate ?? ""} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
          </Field>
        </div>
        <Field label="Term (optional)">
          <Select value={form.termId ?? ""} onChange={(e) => setForm({ ...form, termId: e.target.value })}>
            <option value="">No specific term</option>
            {data?.terms.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </Field>
        <Field label="Section (optional)">
          <Input value={form.appliesToSection ?? ""} onChange={(e) => setForm({ ...form, appliesToSection: e.target.value })} placeholder="Leave blank for all sections" />
        </Field>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <Button loading={saving} onClick={save} disabled={!form.title || !form.startDate || !form.endDate}>Save</Button>
        </div>
      </Modal>

      <Modal open={termDatesOpen} onClose={() => setTermDatesOpen(false)} title={`Term dates${termDatesTarget ? ` · ${termDatesTarget.name}` : ""}`}>
        {termDatesError && <Alert tone="danger">{termDatesError}</Alert>}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 210px), 1fr))", gap: 12 }}>
          <Field label="Term start date" required>
            <Input type="date" value={termDatesForm.startDate} onChange={(e) => setTermDatesForm({ ...termDatesForm, startDate: e.target.value })} />
          </Field>
          <Field label="Term end date" required>
            <Input type="date" value={termDatesForm.endDate} onChange={(e) => setTermDatesForm({ ...termDatesForm, endDate: e.target.value })} />
          </Field>
        </div>
        <Field label="Next term resumption date" hint="This sets the next term’s start date, controls automatic activation, and appears on report cards.">
          <Input type="date" value={termDatesForm.resumptionDate} onChange={(e) => setTermDatesForm({ ...termDatesForm, resumptionDate: e.target.value })} />
        </Field>
        {termDatesTarget?.termNumber === 3 && !nextTermFor(termDatesTarget) && (
          <p style={{ color: "var(--duga-muted)", fontSize: 12.5 }}>Create the next academic session in School Settings before setting a third-term resumption date.</p>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
          <Button variant="ghost" onClick={() => setTermDatesOpen(false)}>Cancel</Button>
          <Button loading={termDatesSaving} disabled={!termDatesForm.startDate || !termDatesForm.endDate} onClick={saveTermDates}>Save dates</Button>
        </div>
      </Modal>
    </div>
  );
}
