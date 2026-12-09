"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Card, Badge, Table, PageHeader, Button, Modal, Field, Input, Select, EmptyState, Alert, Spinner, Icon } from "@duga/ui";
import { api } from "@/lib/client/api";
import { useSection } from "@/components/SectionContext";
import { downloadIdCardsPdf, DEFAULT_ID_CARD_CONFIG, type IdCardSchool, type IdCardStudent, type IdCardConfig } from "@/lib/client/idCards";
import { BulkStudentImport } from "./BulkStudentImport";
import "./students-responsive.css";

interface FeeInfo {
  feeAmount: string;
  feeDays: number;
  feeStartDate: string | null;
  feeEndDate: string | null;
  feesDueDate: string | null;
  feePaidThrough: string | null;
  usedDays: number;
  daysRemaining: number;
  expired: boolean;
}

interface Student {
  id: string;
  admissionNumber: string;
  status: string;
  isBoarding: boolean;
  gender: string | null;
  dateOfBirth: string | null;
  photoUrl: string | null;
  user: { firstName: string; lastName: string; email: string | null; phone: string | null; status: string };
  classGroup: { id: string; session?: { name: string }; level: { name: string; section: string }; name: string } | null;
  parentLinks?: Array<{ isPrimary: boolean; relation: string; parent: { user: { firstName: string; lastName: string; email: string | null; phone: string | null } } }>;
  fee?: FeeInfo;
  // The core school-fee ledger set via "Set school fees" — paid/owing here
  // comes only from standalone payments against this plan, never from the
  // Invoice/FeeStructure system below (that's for other/supplementary fees).
  schoolFee?: { feeAmount: number; paid: number; owing: number } | null;
  scholarshipOverrideId?: string | null;
  balance?: { totalAmount: number; paidAmount: number; balance: number } | null;
  scoreEntryBlocked?: boolean;
  scoreEntryBlockedReason?: string | null;
}

interface ClassOption {
  id: string;
  name: string;
  level: { name: string; section: string };
  session: { name: string };
}

const sameSection = (left: string | null | undefined, right: string | null | undefined) =>
  (left ?? "").trim().toLocaleLowerCase() === (right ?? "").trim().toLocaleLowerCase();

export default function StudentsPage() {
  const [items, setItems] = useState<Student[]>([]);
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [canManage, setCanManage] = useState(false);
  const [canSetFee, setCanSetFee] = useState(false);
  const [role, setRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [editTarget, setEditTarget] = useState<Student | null>(null);
  const [editForm, setEditForm] = useState<Record<string, string>>({});
  const [feeTarget, setFeeTarget] = useState<Student | null>(null);
  const [passwordTarget, setPasswordTarget] = useState<Student | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [feeForm, setFeeForm] = useState<Record<string, string>>({});
  const [promoteTarget, setPromoteTarget] = useState<Student | null>(null);
  const [promoteForm, setPromoteForm] = useState<Record<string, string>>({});
  const [levels, setLevels] = useState<{ id: string; name: string; section: string }[]>([]);
  const [sessions, setSessions] = useState<{ id: string; name: string; terms?: { id: string; status: string; startDate: string | null; endDate: string | null; feesDueDate: string | null }[] }[]>([]);
  const [newClassOpen, setNewClassOpen] = useState(false);
  const [newClass, setNewClass] = useState<Record<string, string>>({});
  const [creatingClass, setCreatingClass] = useState(false);
  const [printingCards, setPrintingCards] = useState<string | null>(null); // studentId, or "batch"
  const [themeOpen, setThemeOpen] = useState(false);
  const [theme, setTheme] = useState<IdCardConfig>(DEFAULT_ID_CARD_CONFIG);
  const [themeSaving, setThemeSaving] = useState(false);
  // Drill-down navigation: overview -> a configured school section (or unassigned) -> classes -> students.
  type View = { name: "overview" } | { name: "category"; section: string } | { name: "class"; section: string; className: string; classId: string };
  const [view, setView] = useState<View>({ name: "overview" });
  const unassignedStudents = items.filter((s) => !s.classGroup);
  const sectionNames = [
    ...classes.map((item) => item.level.section),
    ...levels.map((item) => item.section),
    ...items.flatMap((item) => item.classGroup ? [item.classGroup.level.section] : []),
  ].filter(Boolean);
  const sectionMap = new Map<string, string>();
  for (const name of sectionNames) {
    const key = name.trim().toLocaleLowerCase();
    const existing = sectionMap.get(key);
    if (!existing || (existing === existing.toLocaleUpperCase() && name !== name.toLocaleUpperCase())) sectionMap.set(key, name.trim());
  }
  const schoolSections = [...sectionMap.values()];
  const sectionItems = view.name === "category"
    ? view.section === "UNASSIGNED" ? unassignedStudents : items.filter((item) => sameSection(item.classGroup?.level.section, view.section))
    : [];
  const byClass = new Map<string, Student[]>();
  for (const s of sectionItems) {
    const key = s.classGroup?.id ?? "Unassigned";
    const arr = byClass.get(key) ?? [];
    arr.push(s);
    byClass.set(key, arr);
  }
  const classGroups = [...byClass.entries()].sort(([, a], [, b]) => {
    const label = (rows: Student[]) => rows[0]?.classGroup ? `${rows[0].classGroup.level.name} ${rows[0].classGroup.name}` : "Unassigned";
    return label(a).localeCompare(label(b), undefined, { numeric: true, sensitivity: "base" });
  });
  // The class drill-down keeps the full student list in `items`, so resolve the
  // clicked class's students directly instead of reusing `byClass` (which is
  // only built while viewing the section category and would be empty here).
  const activeClassStudents =
    view.name === "class"
      ? items.filter((item) => {
          if (view.section === "UNASSIGNED") return !item.classGroup && "Unassigned" === view.className;
          const key = item.classGroup?.id ?? null;
          return key === view.classId && sameSection(item.classGroup?.level.section, view.section);
        }).sort((a, b) => a.user.lastName.localeCompare(b.user.lastName, undefined, { sensitivity: "base" }) || a.user.firstName.localeCompare(b.user.firstName, undefined, { sensitivity: "base" }))
      : [];

  const { section } = useSection();
  const load = useCallback(async () => {
    void section;
    setLoading(true);
    setError(null);
    try {
      const data = await api<{ items: Student[]; canManage: boolean; canSetFee: boolean; role: string }>("students", { query: { search: search || undefined } });
      setItems(data.items);
      setCanManage(data.canManage);
      setCanSetFee(data.canSetFee);
      setRole(data.role);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [search, section]);

  useEffect(() => {
    void load();
    const refresh = () => { void load(); };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [load]);

  // When a global section is active, auto-open that section's group.
  useEffect(() => {
    if (!section) return;
    // A section switch is a hard scope boundary: never leave the old section's
    // class list visible while the new data is loading.
    setView({ name: "category", section });
  }, [section]);

  useEffect(() => {
    api<{ items: ClassOption[]; levels: { id: string; name: string; section: string }[]; sessions: { id: string; name: string; terms?: { id: string; status: string; startDate: string | null; endDate: string | null; feesDueDate: string | null }[] }[] }>("classes")
      .then((d) => { setClasses(d.items); setLevels(d.levels ?? []); setSessions(d.sessions ?? []); })
      .catch(() => setClasses([]));
  }, []);

  // The fee-setting inputs default to the current term's dates (most fee
  // plans are "this term's fees") — an admin/bursar can still override them.
  const activeTermDates = (() => {
    const terms = sessions.flatMap((s) => s.terms ?? []);
    const active = terms.find((t) => t.status === "ACTIVE") ?? terms[0];
    return {
      start: active?.startDate ? active.startDate.slice(0, 10) : "",
      end: active?.endDate ? active.endDate.slice(0, 10) : "",
      feesDueDate: active?.feesDueDate ? active.feesDueDate.slice(0, 10) : "",
    };
  })();

  async function printIdCards(studentIds: string[], key: string) {
    if (studentIds.length === 0) return;
    setPrintingCards(key);
    try {
      const d = await api<{ school: IdCardSchool; cards: IdCardStudent[]; theme: IdCardConfig }>("students/idCards", { method: "POST", body: { studentIds } });
      await downloadIdCardsPdf(d.school, d.cards, d.theme);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setPrintingCards(null);
    }
  }

  async function printSectionIdCards(sectionName: string) {
    const key = `section:${sectionName}`;
    setPrintingCards(key);
    try {
      const d = await api<{ school: IdCardSchool; cards: IdCardStudent[]; theme: IdCardConfig }>("students/idCards", { method: "POST", body: { section: sectionName } });
      await downloadIdCardsPdf(d.school, d.cards, d.theme);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setPrintingCards(null);
    }
  }

  async function openThemeEditor() {
    setThemeOpen(true);
    try {
      const t = await api<IdCardConfig>("students/idCardTheme");
      setTheme(t);
    } catch {
      setTheme(DEFAULT_ID_CARD_CONFIG);
    }
  }

  async function saveTheme() {
    setThemeSaving(true);
    try {
      const t = await api<IdCardConfig>("students/saveIdCardTheme", { method: "POST", body: theme });
      setTheme(t);
      setThemeOpen(false);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setThemeSaving(false);
    }
  }

  async function save() {
    setSaving(true);
    try {
      const body = {
        ...form,
        feeStartDate: form.feeStartDate ?? activeTermDates.start,
        feeEndDate: form.feeEndDate ?? activeTermDates.end,
        feesDueDate: form.feesDueDate ?? activeTermDates.feesDueDate,
      };
      const result = await api<{ tempPassword?: string; parentTempPassword?: string }>("students", { method: "POST", body });
      const lines = [
        result.tempPassword ? `Student temporary password: ${result.tempPassword}` : null,
        result.parentTempPassword ? `Parent temporary password: ${result.parentTempPassword}` : null,
      ].filter(Boolean);
      setNotice(lines.length ? `${lines.join(" · ")} — share these directly; each will be asked to change it on first login.` : null);
      setOpen(false);
      setForm({});
      load();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function createAndUseClass() {
    if (!newClass.levelId || !newClass.sessionId || !newClass.name?.trim()) return;
    setCreatingClass(true);
    try {
      const created = await api<{ id: string; levelId: string; sessionId: string; name: string }>("classes", {
        method: "POST",
        body: { levelId: newClass.levelId, sessionId: newClass.sessionId, name: newClass.name.trim() },
      });
      const lvl = levels.find((l) => l.id === created.levelId);
      const sess = sessions.find((s) => s.id === created.sessionId);
      const opt: ClassOption = {
        id: created.id,
        name: created.name,
        level: { name: lvl?.name ?? "?", section: lvl?.section ?? "SECONDARY" },
        session: { name: sess?.name ?? "?" },
      };
      setClasses((c) => [...c, opt]);
      setForm((f) => ({ ...f, classGroupId: created.id }));
      setNewClassOpen(false);
      setNewClass({});
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setCreatingClass(false);
    }
  }

  async function saveEdit() {
    if (!editTarget) return;
    setSaving(true);
    try {
      const result = await api<{ parentTempPassword?: string }>(`students/${editTarget.id}`, { method: "PATCH", body: editForm });
      setNotice(result.parentTempPassword ? `Parent temporary password: ${result.parentTempPassword} — share this directly; they'll be asked to change it on first login.` : null);
      setEditTarget(null);
      load();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function saveFee() {
    if (!feeTarget) return;
    setSaving(true);
    try {
      const body = {
        ...feeForm,
        feeAmount: feeForm.feeAmount ?? feeTarget.fee?.feeAmount ?? "0",
        feeStartDate: feeForm.feeStartDate ?? (feeTarget.fee?.feeStartDate ? feeTarget.fee.feeStartDate.slice(0, 10) : activeTermDates.start),
        feeEndDate: feeForm.feeEndDate ?? (feeTarget.fee?.feeEndDate ? feeTarget.fee.feeEndDate.slice(0, 10) : activeTermDates.end),
        feesDueDate: feeForm.feesDueDate ?? (feeTarget.fee?.feesDueDate ? feeTarget.fee.feesDueDate.slice(0, 10) : activeTermDates.feesDueDate),
      };
      await api(`students/${feeTarget.id}/setFee`, { method: "POST", body });

      // Scholarship is a separate mechanism (FeeOverride) from the fee
      // amount/window above, but toggled from this same modal so a bursar
      // doesn't have to go to a different screen to set it.
      const wantsScholarship = feeForm.scholarship === "true";
      const hadScholarship = Boolean(feeTarget.scholarshipOverrideId);
      if (wantsScholarship && !hadScholarship) {
        await api("fees/setOverride", { method: "POST", body: { studentId: feeTarget.id, reason: "SCHOLARSHIP" } });
      } else if (!wantsScholarship && hadScholarship) {
        await api(`fees/${feeTarget.scholarshipOverrideId}/deactivateOverride`, { method: "POST", body: {} });
      }

      setFeeTarget(null);
      load();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function savePromote() {
    if (!promoteTarget) return;
    setSaving(true);
    try {
      await api(`students/${promoteTarget.id}/promote`, { method: "POST", body: { ...promoteForm } });
      setPromoteTarget(null);
      setPromoteForm({});
      load();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function uploadPhoto(file: File | undefined) {
    if (!file || !editTarget) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload?purpose=student-photo", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Upload failed");
      setEditForm((f) => ({ ...f, photoUrl: json.data.url }));
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setUploading(false);
    }
  }

  function openEdit(s: Student) {
    // Prefer the primary parent when populated; if that account has no phone,
    // fall back to another linked parent that does. Relation order from the
    // database is otherwise unspecified and could hide the number entered at
    // enrollment.
    const parentLinks = s.parentLinks ?? [];
    const parentLink = parentLinks.find((link) => link.isPrimary && (link.parent.user.phone || link.parent.user.email))
      ?? parentLinks.find((link) => link.parent.user.phone)
      ?? parentLinks[0];
    const parent = parentLink?.parent.user;
    setEditTarget(s);
    setEditForm({
      firstName: s.user.firstName,
      lastName: s.user.lastName,
      email: s.user.email ?? "",
      phone: s.user.phone ?? "",
      admissionNumber: s.admissionNumber,
      gender: s.gender ?? "",
      dateOfBirth: s.dateOfBirth ? s.dateOfBirth.slice(0, 10) : "",
      isBoarding: s.isBoarding ? "true" : "false",
      status: s.status,
      currentClassGroupId: "",
      photoUrl: s.photoUrl ?? "",
      parentEmail: parent?.email ?? "",
      parentName: parent ? `${parent.firstName} ${parent.lastName}`.trim() : "",
      parentPhone: parent?.phone ?? "",
    });
  }

  async function toggleScoreEntryBlock(s: Student) {
    const nextBlocked = !s.scoreEntryBlocked;
    let reason: string | undefined;
    if (nextBlocked) {
      reason = window.prompt(`Block result entry for ${s.user.firstName} ${s.user.lastName} — reason (optional, e.g. "Owing fees"):`) ?? undefined;
      if (reason === undefined) return; // cancelled
    } else if (!confirm(`Unblock result entry for ${s.user.firstName} ${s.user.lastName}?`)) {
      return;
    }
    try {
      const updated = await api<Student>(`students/${s.id}/setScoreEntryBlock`, { method: "POST", body: { blocked: nextBlocked, reason } });
      setItems((old) => old.map((it) => (it.id === s.id ? { ...it, scoreEntryBlocked: updated.scoreEntryBlocked, scoreEntryBlockedReason: updated.scoreEntryBlockedReason } : it)));
    } catch (e) {
      alert((e as Error).message);
    }
  }

  async function removeStudent(s: Student) {
    if (!confirm(`Remove "${s.user.firstName} ${s.user.lastName}"? This deactivates their account so they can no longer sign in.`)) return;
    setSaving(true);
    try {
      await api(`students/${s.id}`, { method: "DELETE" });
      load();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function submitTempPassword() {
    if (!passwordTarget) return;
    setPasswordSaving(true);
    setPasswordError(null);
    try {
      const result = await api<{ tempPassword: string }>(`students/${passwordTarget.id}/setTempPassword`, { method: "POST", body: {} });
      setPasswordTarget(null);
      setNotice(`Student can sign in with admission number ${result.tempPassword}; they must change it at first login.`);
    } catch (e) {
      setPasswordError((e as Error).message);
    } finally {
      setPasswordSaving(false);
    }
  }

  // Everything about this child's own school fee — the amount set, what
  // they've paid, what they're owing, and whether their paid-through period
  // has lapsed — in one place. These used to be two separate, confusingly
  // independent-looking columns (a ₦ ledger and a time-window badge) even
  // though both come from the exact same "Set school fees" plan; showing
  // them apart made it look like two different fee systems disagreeing with
  // each other rather than one plan viewed two ways.
  function schoolFeeCell(s: Student) {
    const naira = (v: number) => `₦${v.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
    if (!s.schoolFee || s.schoolFee.feeAmount <= 0) return <Badge tone="neutral">Not set</Badge>;
    const paidBadge =
      s.schoolFee.owing <= 0 ? (
        <Badge tone="success">Paid in full</Badge>
      ) : s.schoolFee.paid > 0 ? (
        <Badge tone="warning">Owing {naira(s.schoolFee.owing)}</Badge>
      ) : (
        <Badge tone="danger">Owing {naira(s.schoolFee.owing)}</Badge>
      );
    const until = s.fee?.feeEndDate ? new Date(s.fee.feeEndDate).toLocaleDateString() : null;
    const accessBadge = !s.fee?.feeAmount || Number(s.fee.feeAmount) === 0 ? null : s.fee.expired ? (
      <Badge tone="danger">Access expired</Badge>
    ) : (
      <Badge tone={s.fee.daysRemaining <= 7 ? "warning" : "success"}>{until ? `Active until ${until}` : `${s.fee.daysRemaining} day${s.fee.daysRemaining === 1 ? "" : "s"} left`}</Badge>
    );
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 3, alignItems: "flex-start" }}>
        <div style={{ fontSize: 12.5 }}>
          Fee: <strong>{naira(s.schoolFee.feeAmount)}</strong> &nbsp;·&nbsp; Paid: {naira(s.schoolFee.paid)}
        </div>
        {paidBadge}
        {accessBadge}
      </div>
    );
  }

  // "Other fees" — whatever's billed through Invoices/Fee Structures (PTA
  // levy, excursions, and the like), entirely separate from the core school
  // fee above. `s.balance` is only computed from actual Invoice rows — a
  // student with NO invoice yet (nobody has run "Generate invoices" for
  // their class/term on the Fees page) also has `balance: null` here, which
  // used to render as the exact same blank "—" as a student who's paid in
  // full. Those are very different situations for a bursar, so they now get
  // distinct badges.
  function balanceBadge(s: Student) {
    if (s.scholarshipOverrideId) return <Badge tone="info">Scholarship</Badge>;
    const naira = (v: number) => `₦${v.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
    if (!s.balance) return <Badge tone="neutral">Not yet invoiced</Badge>;
    if (s.balance.balance <= 0) return <Badge tone="success">Paid in full</Badge>;
    return s.balance.paidAmount > 0 ? (
      <Badge tone="warning">Partly paid — owes {naira(s.balance.balance)}</Badge>
    ) : (
      <Badge tone="danger">Owing {naira(s.balance.balance)}</Badge>
    );
  }

  return (
    <div>
      <PageHeader
        title="Students"
        subtitle={canManage ? "Enroll, search and manage students and their fee access." : canSetFee ? "Search students and set their fee access." : "Search and view students."}
        actions={
          canManage ? (
            <div style={{ display: "flex", gap: 8 }}>
              {role === "OWNER" && <BulkStudentImport classes={classes} onComplete={() => { void load(); }} />}
              <Link href="/portal/students/archive" className="duga-btn duga-btn--outline">Archive</Link>
              <Button onClick={() => setOpen(true)}>
                <Icon name="plus" size={16} /> Enroll student
              </Button>
            </div>
          ) : undefined
        }
      />

      <div style={{ marginBottom: 16, display: "flex", gap: 10 }}>
        <Input placeholder="Search by name or admission number…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Button variant="outline" onClick={load}>Search</Button>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}
      {loading ? (
        <Spinner size={28} />
      ) : items.length === 0 ? (
        <EmptyState title="No students found" hint="Enroll a new student to get started." />
      ) : view.name === "overview" ? (
        <div className="classes-drill">
          {schoolSections.map((schoolSection, index) => {
            const count = items.filter((item) => sameSection(item.classGroup?.level.section, schoolSection)).length;
            return (
              <button key={schoolSection} className={`classes-drill-card${index % 2 ? " classes-drill-card--primary" : ""}`} onClick={() => setView({ name: "category", section: schoolSection })}>
                <div className="classes-drill-card__icon"><Icon name="students" size={20} /></div>
                <div className="classes-drill-card__title">{schoolSection}</div>
                <div className="classes-drill-card__sub">Students grouped by class</div>
                <div className="classes-drill-card__foot">
                  <Badge tone={index % 2 ? "info" : "accent"}>{count}</Badge>
                  <span className="classes-drill-card__manage">Open {schoolSection} →</span>
                </div>
              </button>
            );
          })}
          {unassignedStudents.length > 0 && (
            <button className="classes-drill-card" onClick={() => setView({ name: "category", section: "UNASSIGNED" })}>
              <div className="classes-drill-card__icon"><Icon name="students" size={20} /></div>
              <div className="classes-drill-card__title">Unassigned</div>
              <div className="classes-drill-card__sub">Students not yet placed in a class</div>
              <div className="classes-drill-card__foot">
                <Badge tone="neutral">{unassignedStudents.length}</Badge>
                <span className="classes-drill-card__manage">Review →</span>
              </div>
            </button>
          )}
        </div>
      ) : view.name === "category" ? (
        <div style={{ display: "grid", gap: 18 }}>
          <div className="classes-crumb">
            <Button variant="ghost" size="sm" onClick={() => setView({ name: "overview" })}>
              <Icon name="back" size={14} /> Students
            </Button>
            <span className="classes-crumb__sep">/</span>
            <span className="classes-crumb__current">
              {view.section === "UNASSIGNED" ? "Unassigned" : view.section}
            </span>
          </div>

          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginBottom: 12 }}>
              <h2 style={{ fontSize: 17, margin: 0, color: "var(--duga-primary-ink)" }}>
                {view.section === "UNASSIGNED" ? "Unassigned" : view.section} classes
                <span style={{ fontSize: 12.5, fontWeight: 600, color: "var(--duga-muted)", marginLeft: 6 }}>({sectionItems.length} students)</span>
              </h2>
              {role === "OWNER" && view.section !== "UNASSIGNED" && (
                <Button
                  size="sm"
                  variant="outline"
                  loading={printingCards === `section:${view.section}`}
                  onClick={() => printSectionIdCards(view.section)}
                >
                  <Icon name="reports" size={14} /> Download all {view.section} ID cards (PDF)
                </Button>
              )}
            </div>
            {classGroups.length === 0 ? (
              <EmptyState title={`No ${view.section === "UNASSIGNED" ? "unassigned" : view.section.toLowerCase()} classes yet`} hint="Enroll students into classes to see them grouped here." />
            ) : (
              <div className="classes-drill">
                {classGroups.map(([classId, classStudents], index) => {
                  const group = classStudents[0]?.classGroup;
                  const className = group ? `${group.level.name} ${group.name}` : "Unassigned";
                  return (
                  <button key={classId} type="button" className={`classes-drill-card${index % 2 ? " classes-drill-card--primary" : ""}`} onClick={() => setView({ name: "class", section: view.section, className, classId })}>
                    <div className="classes-drill-card__icon"><Icon name="classes" size={20} /></div>
                    <div className="classes-drill-card__title">{className}</div>
                    <div className="classes-drill-card__sub">{group?.session?.name && `${group.session.name} · `}Click to view the students in this class</div>
                    <div className="classes-drill-card__foot">
                      <Badge tone={index % 2 ? "info" : "accent"}>{classStudents.length} {search.trim() ? "matching " : ""}student{classStudents.length === 1 ? "" : "s"}</Badge>
                      <span className="classes-drill-card__manage">View students →</span>
                    </div>
                  </button>
                ); })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 18 }}>
          <div className="classes-crumb">
            <Button variant="ghost" size="sm" onClick={() => setView({ name: "category", section: view.section })}>
              <Icon name="back" size={14} /> {view.section === "UNASSIGNED" ? "Unassigned" : view.section}
            </Button>
            <span className="classes-crumb__sep">/</span>
            <span className="classes-crumb__current">{view.className}</span>
          </div>

          <Card key={view.className} title={view.className} className="students-group-card">
            <div className="students-class-tools" style={{ marginBottom: 10, display: "flex", alignItems: "center", gap: 8 }}>
              <Badge tone="neutral">{activeClassStudents.length} student{activeClassStudents.length === 1 ? "" : "s"}</Badge>
              {activeClassStudents.length > 0 && (
                <Button
                  size="sm"
                  variant="outline"
                  loading={printingCards === "batch"}
                  onClick={() => printIdCards(activeClassStudents.map((s) => s.id), "batch")}
                >
                  <Icon name="reports" size={14} /> Print ID cards for class
                </Button>
              )}
              <Button size="sm" variant="ghost" onClick={openThemeEditor}>
                <Icon name="settings" size={14} /> Customize ID card
              </Button>
            </div>
            <Table headers={["Adm No.", "Name", "Status", "School fees", "Other fees", "Result entry", "Actions"]}>
              {activeClassStudents.map((s) => (
                <tr key={s.id}>
                  <td>{s.admissionNumber}</td>
                  <td>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      {s.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={s.photoUrl} alt="" style={{ width: 34, height: 34, borderRadius: "50%", objectFit: "cover", border: "1px solid var(--duga-border)" }} />
                      ) : (
                        <div style={{ width: 34, height: 34, borderRadius: "50%", background: "linear-gradient(135deg, var(--duga-primary), var(--duga-gold))", color: "#fff", display: "grid", placeItems: "center", fontWeight: 700, fontSize: 12, flexShrink: 0 }}>
                          {`${s.user.firstName[0] ?? ""}${s.user.lastName[0] ?? ""}`.toUpperCase()}
                        </div>
                      )}
                      <span>
                        {s.user.lastName}, {s.user.firstName}
                        <div style={{ fontSize: 12, color: "var(--duga-muted)" }}>{s.user.email || "—"}</div>
                      </span>
                    </div>
                  </td>
                  <td><Badge tone={s.status === "ACTIVE" ? "success" : "warning"}>{s.status}</Badge></td>
                  <td>{schoolFeeCell(s)}</td>
                  <td>{balanceBadge(s) ?? <span style={{ color: "var(--duga-muted)", fontSize: 12.5 }}>—</span>}</td>
                  <td>
                    {s.scoreEntryBlocked ? (
                      <Badge tone="danger">🔒 Blocked{s.scoreEntryBlockedReason ? ` — ${s.scoreEntryBlockedReason}` : ""}</Badge>
                    ) : (
                      <span style={{ color: "var(--duga-muted)", fontSize: 12.5 }}>Open</span>
                    )}
                  </td>
                  <td>
                    <div className="students-row-actions" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      {canManage && <Button size="sm" variant="ghost" onClick={() => openEdit(s)}>Edit</Button>}
                      {canManage && <Button size="sm" variant="ghost" onClick={() => { setPasswordTarget(s); setPasswordError(null); }}>Reset password</Button>}
                      {canSetFee && <Button size="sm" variant="outline" onClick={() => { setFeeTarget(s); setFeeForm({}); }}>Set school fees</Button>}
                      {canManage && <Button size="sm" variant="outline" onClick={() => { setPromoteTarget(s); setPromoteForm({}); }}>Move class</Button>}
                      {canManage && (
                        <Button size="sm" variant={s.scoreEntryBlocked ? "outline" : "danger"} onClick={() => toggleScoreEntryBlock(s)}>
                          {s.scoreEntryBlocked ? "Unblock results" : "Block results"}
                        </Button>
                      )}
                      <Button size="sm" variant="outline" loading={printingCards === s.id} onClick={() => printIdCards([s.id], s.id)}>ID card</Button>
                      {canManage && <Button size="sm" variant="danger" onClick={() => removeStudent(s)}>Remove</Button>}
                    </div>
                  </td>
                </tr>
              ))}
            </Table>
          </Card>
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Enroll new student" wide>
        <div className="duga-form-grid">
          <Field label="Last name (surname)" required>
            <Input value={form.lastName ?? ""} onChange={(e) => setForm({ ...form, lastName: e.target.value })} placeholder="Surname" />
          </Field>
          <Field label="First and other names" required>
            <Input value={form.firstName ?? ""} onChange={(e) => setForm({ ...form, firstName: e.target.value })} placeholder="First name and other names" />
          </Field>
          <Field label="Email">
            <Input value={form.email ?? ""} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="student@school.com" />
          </Field>
          <Field label="Phone">
            <Input value={form.phone ?? ""} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="0803 000 0000" />
          </Field>
          <Field label="Class" required>
            <Select value={form.classGroupId ?? ""} onChange={(e) => { const v = e.target.value; if (v === "__new__") { setNewClassOpen(true); setForm({ ...form, classGroupId: "" }); } else { setNewClassOpen(false); setForm({ ...form, classGroupId: v }); } }}>
              <option value="">Select class…</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.level.name} {c.name} ({c.session.name})</option>
              ))}
              <option value="__new__">＋ Add new class…</option>
            </Select>
          </Field>
          {newClassOpen && (
            <div style={{ gridColumn: "1 / -1", border: "1px solid var(--duga-border)", borderRadius: 12, padding: 14, background: "var(--duga-surface-2, #fafafa)" }}>
              <div style={{ fontWeight: 700, fontSize: 13, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--duga-muted)", marginBottom: 12 }}>Create the class first</div>
              <div className="duga-form-grid">
                <Field label="Level" required>
                  <Select value={newClass.levelId ?? ""} onChange={(e) => setNewClass({ ...newClass, levelId: e.target.value })}>
                    <option value="">Select level…</option>
                    {schoolSections.map((schoolSection) => {
                      const sectionLevels = levels.filter((level) => sameSection(level.section, schoolSection));
                      return sectionLevels.length > 0 ? <optgroup key={schoolSection} label={schoolSection}>{sectionLevels.map((level) => <option key={level.id} value={level.id}>{level.name}</option>)}</optgroup> : null;
                    })}
                  </Select>
                </Field>
                <Field label="Session" required>
                  <Select value={newClass.sessionId ?? ""} onChange={(e) => setNewClass({ ...newClass, sessionId: e.target.value })}>
                    <option value="">Select session…</option>
                    {sessions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </Select>
                </Field>
                <Field label="Class name" required hint="e.g. A, B or Red">
                  <Input value={newClass.name ?? ""} onChange={(e) => setNewClass({ ...newClass, name: e.target.value })} placeholder="e.g. 2A" />
                </Field>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 12 }}>
                <Button variant="ghost" size="sm" onClick={() => setNewClassOpen(false)}>Cancel</Button>
                <Button size="sm" onClick={createAndUseClass} loading={creatingClass} disabled={!newClass.levelId || !newClass.sessionId || !newClass.name?.trim()}>Create class &amp; select</Button>
              </div>
            </div>
          )}
          <Field label="Gender">
            <Select value={form.gender ?? ""} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
              <option value="">Select…</option>
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
            </Select>
          </Field>
          <Field label="Date of birth">
            <Input type="date" value={form.dateOfBirth ?? ""} onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })} />
          </Field>
          <Field label="Admission number">
            <Input value={form.admissionNumber ?? ""} onChange={(e) => setForm({ ...form, admissionNumber: e.target.value })} placeholder="Auto if empty" />
          </Field>
          <Field label="School fee amount (₦)">
            <Input type="number" value={form.feeAmount ?? ""} onChange={(e) => setForm({ ...form, feeAmount: e.target.value })} placeholder="e.g. 150000" />
          </Field>
          <Field label="Fee period — start date" hint="Defaults to the current term.">
            <Input type="date" value={form.feeStartDate ?? activeTermDates.start} onChange={(e) => setForm({ ...form, feeStartDate: e.target.value })} />
          </Field>
          <Field label="Fee period — end date" hint="The portal locks when this date passes and the fee isn't fully paid.">
            <Input type="date" value={form.feeEndDate ?? activeTermDates.end} onChange={(e) => setForm({ ...form, feeEndDate: e.target.value })} />
          </Field>
          <Alert tone="info">The admission number will be the student’s initial password.</Alert>
          <Field label="Boarding">
            <Select value={form.isBoarding ?? "false"} onChange={(e) => setForm({ ...form, isBoarding: e.target.value })}>
              <option value="false">No</option>
              <option value="true">Yes</option>
            </Select>
          </Field>
          <Field label="Parent email">
            <Input value={form.parentEmail ?? ""} onChange={(e) => setForm({ ...form, parentEmail: e.target.value })} placeholder="parent@email.com" />
          </Field>
          <Field label="Parent name">
            <Input value={form.parentName ?? ""} onChange={(e) => setForm({ ...form, parentName: e.target.value })} placeholder="Parent name" />
          </Field>
          <Field label="Parent phone" hint="Used for parent login and as the temporary password.">
            <Input value={form.parentPhone ?? ""} onChange={(e) => setForm({ ...form, parentPhone: e.target.value })} placeholder="0803 000 0000" />
          </Field>
        </div>
        {(form.feeStartDate ?? activeTermDates.start) && (form.feeEndDate ?? activeTermDates.end) && (
          <div style={{ marginTop: 10 }}>
            <Alert tone="info">
              This sets the fee plan for {form.feeStartDate ?? activeTermDates.start} to {form.feeEndDate ?? activeTermDates.end}, unlocked once the full amount is paid. Access begins after payment; a part-payment grants the matching proportion of that period.
            </Alert>
          </div>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 18 }}>
          <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={save} loading={saving}>Enroll</Button>
        </div>
      </Modal>

      <Modal open={!!editTarget} onClose={() => setEditTarget(null)} title={editTarget ? `Edit — ${editTarget.user.firstName} ${editTarget.user.lastName}` : ""}>
        <Field label="Photo">
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {editForm.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={editForm.photoUrl} alt="Student" style={{ width: 48, height: 48, borderRadius: "50%", objectFit: "cover", border: "1px solid var(--duga-border)", flexShrink: 0 }} />
            ) : (
              <div style={{ width: 48, height: 48, borderRadius: "50%", background: "linear-gradient(135deg, var(--duga-primary), var(--duga-gold))", color: "#fff", display: "grid", placeItems: "center", fontWeight: 700, flexShrink: 0 }}>
                {`${(editTarget?.user.firstName[0] ?? "")}${(editTarget?.user.lastName[0] ?? "")}`.toUpperCase()}
              </div>
            )}
            <Input value={editForm.photoUrl ?? ""} onChange={(e) => setEditForm({ ...editForm, photoUrl: e.target.value })} placeholder="Paste image URL or upload" />
            <label className="duga-btn duga-btn--outline duga-btn--sm" style={{ flexShrink: 0, cursor: "pointer", margin: 0 }}>
              <input type="file" accept="image/jpeg,image/png,image/webp" style={{ display: "none" }} onChange={(e) => uploadPhoto(e.target.files?.[0])} />
              {uploading ? "Uploading…" : "Upload"}
            </label>
          </div>
        </Field>
        <div className="duga-form-grid" style={{ marginTop: 14 }}>
          <Field label="Last name (surname)" required>
            <Input value={editForm.lastName ?? ""} onChange={(e) => setEditForm({ ...editForm, lastName: e.target.value })} />
          </Field>
          <Field label="First and other names" required>
            <Input value={editForm.firstName ?? ""} onChange={(e) => setEditForm({ ...editForm, firstName: e.target.value })} />
          </Field>
          <Field label="Email">
            <Input type="email" value={editForm.email ?? ""} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} placeholder="Leave empty if they use admission number" />
          </Field>
          <Field label="Phone">
            <Input value={editForm.phone ?? ""} onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })} placeholder="0803 000 0000" />
          </Field>
          <Field label="Gender">
            <Select value={editForm.gender ?? ""} onChange={(e) => setEditForm({ ...editForm, gender: e.target.value })}>
              <option value="">Select…</option>
              <option value="MALE">Male</option>
              <option value="FEMALE">Female</option>
            </Select>
          </Field>
          <Field label="Date of birth">
            <Input type="date" value={editForm.dateOfBirth ?? ""} onChange={(e) => setEditForm({ ...editForm, dateOfBirth: e.target.value })} />
          </Field>
          <Field label="Boarding">
            <Select value={editForm.isBoarding ?? "false"} onChange={(e) => setEditForm({ ...editForm, isBoarding: e.target.value })}>
              <option value="false">No</option>
              <option value="true">Yes</option>
            </Select>
          </Field>
          <Field label="Status">
            <Select value={editForm.status ?? ""} onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}>
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="WITHDRAWN">Withdrawn</option>
              <option value="GRADUATED">Graduated</option>
            </Select>
          </Field>
          <Field label="Admission number">
            <Input value={editForm.admissionNumber ?? ""} onChange={(e) => setEditForm({ ...editForm, admissionNumber: e.target.value })} />
          </Field>
          <Field label="Class">
            <Select value={editForm.currentClassGroupId ?? ""} onChange={(e) => setEditForm({ ...editForm, currentClassGroupId: e.target.value })}>
              <option value="">Leave unchanged</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>{c.level.name} {c.name} ({c.session.name})</option>
              ))}
            </Select>
          </Field>
        </div>
        <div style={{ marginTop: 18, borderTop: "1px solid var(--duga-border)", paddingTop: 14 }}>
          <div style={{ fontWeight: 700, fontSize: 13, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--duga-muted)", marginBottom: 12 }}>Parent / guardian</div>
          {(editTarget?.parentLinks?.length ?? 0) > 0 ? (
            <div style={{ display: "grid", gap: 8, marginBottom: 14 }}>
              <div style={{ fontSize: 12.5, fontWeight: 650, color: "var(--duga-muted)" }}>Saved parent contacts</div>
              {editTarget!.parentLinks!.map((link, index) => {
                const user = link.parent.user;
                return (
                  <div key={`${user.phone ?? user.email ?? index}-${index}`} style={{ border: "1px solid var(--duga-border)", borderRadius: 8, padding: "9px 11px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <div>
                      <div style={{ fontWeight: 650 }}>{`${user.firstName} ${user.lastName}`.trim() || "Parent / guardian"}{link.isPrimary ? " · Primary" : ""}</div>
                      <div style={{ color: "var(--duga-muted)", fontSize: 12.5, marginTop: 2 }}>
                        {user.phone || "No phone on file"}{user.email ? ` · ${user.email}` : ""}
                      </div>
                    </div>
                    <Badge tone="neutral">{link.relation.toLowerCase()}</Badge>
                  </div>
                );
              })}
            </div>
          ) : (
            <Alert tone="info">No parent contacts are linked to this student yet.</Alert>
          )}
          <div className="duga-form-grid">
            <Field label="Parent email">
              <Input value={editForm.parentEmail ?? ""} onChange={(e) => setEditForm({ ...editForm, parentEmail: e.target.value })} placeholder="parent@email.com" />
            </Field>
            <Field label="Parent name">
              <Input value={editForm.parentName ?? ""} onChange={(e) => setEditForm({ ...editForm, parentName: e.target.value })} placeholder="Parent name" />
            </Field>
            <Field label="Parent phone" hint="This phone number will be reset as the temporary password.">
              <Input value={editForm.parentPhone ?? ""} onChange={(e) => setEditForm({ ...editForm, parentPhone: e.target.value })} placeholder="0803 000 0000" />
            </Field>
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 18 }}>
          <Button variant="ghost" onClick={() => setEditTarget(null)}>Cancel</Button>
          <Button onClick={saveEdit} loading={saving}>Save</Button>
        </div>
      </Modal>

      <Modal open={!!feeTarget} onClose={() => setFeeTarget(null)} title={feeTarget ? `Set school fees — ${feeTarget.user.firstName} ${feeTarget.user.lastName}` : ""}>
        {feeTarget?.schoolFee && feeTarget.schoolFee.feeAmount > 0 && (
          <div style={{ marginBottom: 12 }}>
            <Alert tone="info">
              Paid so far this period: ₦{feeTarget.schoolFee.paid.toLocaleString()} of ₦{feeTarget.schoolFee.feeAmount.toLocaleString()}
              {feeTarget.schoolFee.owing > 0 ? ` — owing ₦${feeTarget.schoolFee.owing.toLocaleString()}.` : " — paid in full."}
            </Alert>
          </div>
        )}
        {feeTarget?.fee?.expired && (
          <div style={{ marginBottom: 12 }}>
            <Alert tone="danger">This child&apos;s fee access has expired. Renew it below to reopen their portal access.</Alert>
          </div>
        )}
        <div className="duga-form-grid">
          <Field label="School fee amount (₦)" required>
            <Input type="number" value={feeForm.feeAmount ?? (feeTarget?.fee?.feeAmount ?? "")} onChange={(e) => setFeeForm({ ...feeForm, feeAmount: e.target.value })} placeholder="e.g. 150000" />
          </Field>
          <Field label="Fee period — start date" required hint="Defaults to the current term.">
            <Input
              type="date"
              value={feeForm.feeStartDate ?? (feeTarget?.fee?.feeStartDate ? feeTarget.fee.feeStartDate.slice(0, 10) : activeTermDates.start)}
              onChange={(e) => setFeeForm({ ...feeForm, feeStartDate: e.target.value })}
            />
          </Field>
          <Field label="Fee period — end date" required hint="The portal locks when this date passes and the fee isn't fully paid.">
            <Input
              type="date"
              value={feeForm.feeEndDate ?? (feeTarget?.fee?.feeEndDate ? feeTarget.fee.feeEndDate.slice(0, 10) : activeTermDates.end)}
              onChange={(e) => setFeeForm({ ...feeForm, feeEndDate: e.target.value })}
            />
          </Field>
          <Field label="Fees due by (optional)" hint="After this date, access requires full payment.">
            <Input
              type="date"
              value={feeForm.feesDueDate ?? (feeTarget?.fee?.feesDueDate ? feeTarget.fee.feesDueDate.slice(0, 10) : activeTermDates.feesDueDate)}
              onChange={(e) => setFeeForm({ ...feeForm, feesDueDate: e.target.value })}
            />
          </Field>
        </div>
        {(feeForm.feeStartDate ?? feeTarget?.fee?.feeStartDate ?? activeTermDates.start) && (feeForm.feeEndDate ?? feeTarget?.fee?.feeEndDate ?? activeTermDates.end) && (
          <div style={{ marginTop: 10 }}>
          <Alert tone="info">Access follows the amount paid until the due date; full payment is required after it.</Alert>
          </div>
        )}
        <div style={{ marginTop: 14 }}>
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
            <input
              type="checkbox"
              checked={feeForm.scholarship === "true" || (feeForm.scholarship === undefined && Boolean(feeTarget?.scholarshipOverrideId))}
              onChange={(e) => setFeeForm({ ...feeForm, scholarship: e.target.checked ? "true" : "false" })}
            />
            This student is on scholarship
          </label>
          <div style={{ fontSize: 12.5, color: "var(--duga-muted)", marginTop: 4, marginLeft: 24 }}>
            Grants access to every fee-gated feature regardless of the fee window above — no payment required from this family.
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 18 }}>
          <Button variant="ghost" onClick={() => setFeeTarget(null)}>Cancel</Button>
          <Button onClick={saveFee} loading={saving}>Save fee</Button>
        </div>
      </Modal>

      <Modal open={!!promoteTarget} onClose={() => setPromoteTarget(null)} title={promoteTarget ? `Move to class — ${promoteTarget.user.firstName} ${promoteTarget.user.lastName}` : ""}>
        <div style={{ marginBottom: 12 }}>
          <Alert tone="info">Moving a student places them in a new class and records it in their placement history (e.g. promoting to the next grade).</Alert>
        </div>
        <Field label="New class" required>
          <Select value={promoteForm.classGroupId ?? ""} onChange={(e) => setPromoteForm({ ...promoteForm, classGroupId: e.target.value })}>
            <option value="">Select class…</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>{c.level.name} {c.name} ({c.session.name})</option>
            ))}
          </Select>
        </Field>
        <Field label="Reason (optional)">
          <Input value={promoteForm.reason ?? ""} onChange={(e) => setPromoteForm({ ...promoteForm, reason: e.target.value })} placeholder="e.g. Promoted to next grade" />
        </Field>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 18 }}>
          <Button variant="ghost" onClick={() => setPromoteTarget(null)}>Cancel</Button>
          <Button onClick={savePromote} loading={saving}>Move student</Button>
        </div>
      </Modal>

      <Modal open={!!passwordTarget} onClose={() => setPasswordTarget(null)} title={passwordTarget ? `Reset password — ${passwordTarget.user.firstName} ${passwordTarget.user.lastName}` : ""}>
        <Alert tone="info">The student’s admission number becomes the temporary password. They must change it at first login.</Alert>
        {passwordError && <Alert tone="danger">{passwordError}</Alert>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 18 }}>
          <Button variant="ghost" onClick={() => setPasswordTarget(null)}>Cancel</Button>
          <Button onClick={submitTempPassword} loading={passwordSaving}>Reset to admission number</Button>
        </div>
      </Modal>

      <Modal open={themeOpen} onClose={() => setThemeOpen(false)} title="Customize ID card">
        <div className="students-id-theme-content">
        <div style={{ marginBottom: 12 }}>
          <Alert tone="info">These settings apply to every ID card printed for this school.</Alert>
        </div>
        <Field label="Card size">
          <Select value={theme.size} onChange={(e) => setTheme({ ...theme, size: e.target.value as IdCardConfig["size"] })}>
            <option value="SMALL">Small</option>
            <option value="STANDARD">Standard (CR80)</option>
            <option value="LARGE">Large</option>
          </Select>
        </Field>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 180px), 1fr))", gap: 12 }}>
          <Field label="Primary color">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <input type="color" value={theme.primary} onChange={(e) => setTheme({ ...theme, primary: e.target.value })} style={{ width: 44, height: 34, padding: 0, border: "1px solid var(--duga-border)", borderRadius: 6, background: "none" }} />
              <Input value={theme.primary} onChange={(e) => setTheme({ ...theme, primary: e.target.value })} style={{ maxWidth: 110 }} />
            </div>
          </Field>
          <Field label="Accent color">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <input type="color" value={theme.accent} onChange={(e) => setTheme({ ...theme, accent: e.target.value })} style={{ width: 44, height: 34, padding: 0, border: "1px solid var(--duga-border)", borderRadius: 6, background: "none" }} />
              <Input value={theme.accent} onChange={(e) => setTheme({ ...theme, accent: e.target.value })} style={{ maxWidth: 110 }} />
            </div>
          </Field>
          <Field label="Text color">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <input type="color" value={theme.inkColor} onChange={(e) => setTheme({ ...theme, inkColor: e.target.value })} style={{ width: 44, height: 34, padding: 0, border: "1px solid var(--duga-border)", borderRadius: 6, background: "none" }} />
              <Input value={theme.inkColor} onChange={(e) => setTheme({ ...theme, inkColor: e.target.value })} style={{ maxWidth: 110 }} />
            </div>
          </Field>
          <Field label="Muted text color">
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <input type="color" value={theme.mutedColor} onChange={(e) => setTheme({ ...theme, mutedColor: e.target.value })} style={{ width: 44, height: 34, padding: 0, border: "1px solid var(--duga-border)", borderRadius: 6, background: "none" }} />
              <Input value={theme.mutedColor} onChange={(e) => setTheme({ ...theme, mutedColor: e.target.value })} style={{ maxWidth: 110 }} />
            </div>
          </Field>
        </div>
        <Field label="Card content">
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))", gap: 10, marginTop: 4 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
              <input type="checkbox" checked={theme.showBackground} onChange={(e) => setTheme({ ...theme, showBackground: e.target.checked })} />
              Faceted background texture
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
              <input type="checkbox" checked={theme.showLogo} onChange={(e) => setTheme({ ...theme, showLogo: e.target.checked })} />
              School logo
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
              <input type="checkbox" checked={theme.showClassSection} onChange={(e) => setTheme({ ...theme, showClassSection: e.target.checked })} />
              Class &amp; section
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
              <input type="checkbox" checked={theme.showAdmissionNumber} onChange={(e) => setTheme({ ...theme, showAdmissionNumber: e.target.checked })} />
              Admission number
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
              <input type="checkbox" checked={theme.showDateOfBirth} onChange={(e) => setTheme({ ...theme, showDateOfBirth: e.target.checked })} />
              Date of birth
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
              <input type="checkbox" checked={theme.showGender} onChange={(e) => setTheme({ ...theme, showGender: e.target.checked })} />
              Gender
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
              <input type="checkbox" checked={theme.showQrCode} onChange={(e) => setTheme({ ...theme, showQrCode: e.target.checked })} />
              QR gate code (back)
            </label>
          </div>
        </Field>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 18 }}>
          <Button variant="ghost" onClick={() => setThemeOpen(false)}>Cancel</Button>
          <Button onClick={saveTheme} loading={themeSaving}>Save</Button>
        </div>
        </div>
      </Modal>
    </div>
  );
}
