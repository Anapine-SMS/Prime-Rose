"use client";

import { useEffect, useState } from "react";
import { Card, Badge, Table, PageHeader, Button, Modal, Field, Input, Select, EmptyState, Alert, Spinner, Icon } from "@duga/ui";
import { api } from "@/lib/client/api";
import { useSection } from "@/components/SectionContext";

interface StaffUser {
  id: string;
  role: string;
  email: string | null;
  phone: string | null;
  avatarUrl: string | null;
  status: string;
  firstName: string;
  lastName: string;
  teacher?: { staffNumber: string; specialty: string | null; subjectIds?: string[] | null; sections?: string[] | null; designation: string | null; maxPeriodsPerDay?: number | null; signatureUrl?: string | null } | null;
  admin?: { designation: string | null; sections?: string[] | null; staffNumber?: string | null; signatureUrl?: string | null } | null;
}
interface Subject { id: string; name: string; section: string }

export default function StaffPage() {
  const { section } = useSection();
  const [items, setItems] = useState<StaffUser[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [sections, setSections] = useState<string[]>([]);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [selectedSections, setSelectedSections] = useState<string[]>([]);
  const [currentRole, setCurrentRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [uploadingSignature, setUploadingSignature] = useState(false);
  const [editing, setEditing] = useState<StaffUser | null>(null);

  // Reset-password modal
  const [resetTarget, setResetTarget] = useState<StaffUser | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);
  const [resetSaving, setResetSaving] = useState(false);
  // Change-role modal (owner only)
  const [roleTarget, setRoleTarget] = useState<StaffUser | null>(null);
  const [roleValue, setRoleValue] = useState("");
  const [roleSaving, setRoleSaving] = useState(false);
  const [roleError, setRoleError] = useState<string | null>(null);
  const canManage = (user: StaffUser) => currentRole === "OWNER" || !["OWNER", "ADMIN", "BURSAR"].includes(user.role);
  // Only OWNER/ADMIN hold "staff:manage" — everyone else who can reach this
  // page (e.g. BURSAR, per its view-only staff list) must never see "Add staff".
  const canAddStaff = currentRole === "OWNER" || currentRole === "ADMIN";

  async function load() {
    setLoading(true);
    try {
      const data = await api<{ items: StaffUser[]; subjects: Subject[]; sections?: string[]; role: string }>("staff");
      setItems(data.items);
      setSubjects(data.subjects ?? []);
      setSections(data.sections?.length ? data.sections : ["PRIMARY", "SECONDARY"]);
      setCurrentRole(data.role);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [section]);

  async function save() {
    setSaving(true);
    try {
      if (editing) {
        await api(`staff/${editing.id}`, { method: "PATCH", body: { ...form, subjectIds: selectedSubjectIds, sections: selectedSections } });
        setNotice("Staff member updated.");
      } else {
        const result = await api<{ tempPassword?: string; staffNumber?: string }>("staff", { method: "POST", body: { ...form, subjectIds: selectedSubjectIds, sections: selectedSections } });
        setNotice(`Staff member added. Staff ID: ${result.staffNumber ?? ""}. Initial password: ${result.tempPassword ?? result.staffNumber ?? "staff ID"}. They must change it at first login.`);
      }
      setOpen(false);
      setEditing(null);
      setForm({});
      setSelectedSubjectIds([]);
      setSelectedSections([]);
      load();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function uploadStaffSignature(file: File | undefined) {
    if (!file || !editing) return;
    setUploadingSignature(true);
    try {
      const data = new FormData();
      data.append("file", file);
      const response = await fetch("/api/upload?purpose=signature", { method: "POST", body: data });
      const json = await response.json();
      if (!response.ok || !json.ok) throw new Error(json.error || "Signature upload failed");
      const signatureUrl = String(json.data.url);
      await api(`staff/${editing.id}`, { method: "PATCH", body: { signatureUrl } });
      setEditing({ ...editing, teacher: editing.teacher ? { ...editing.teacher, signatureUrl } : null, admin: editing.admin ? { ...editing.admin, signatureUrl } : null });
      setNotice("Staff signature updated and applied to report cards.");
      await load();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setUploadingSignature(false);
    }
  }

  function openEdit(u: StaffUser) {
    setEditing(u);
    setForm({
      role: u.role,
      staffNumber: u.teacher?.staffNumber ?? u.admin?.staffNumber ?? "",
      firstName: u.firstName,
      lastName: u.lastName,
      email: u.email ?? "",
      status: u.status,
      phone: u.phone ?? "",
      specialty: u.teacher?.specialty ?? "",
      designation: u.teacher?.designation ?? u.admin?.designation ?? "",
      maxPeriodsPerDay: u.teacher?.maxPeriodsPerDay != null ? String(u.teacher.maxPeriodsPerDay) : "",
      alsoTeaches: u.role === "ADMIN" && u.teacher ? "true" : "false",
    });
    setSelectedSubjectIds(u.teacher?.subjectIds ?? []);
    setSelectedSections(u.teacher?.sections ?? u.admin?.sections ?? []);
    setError(null);
    setOpen(true);
  }

  async function removeStaff(u: StaffUser) {
    if (!confirm(`Remove ${u.firstName} ${u.lastName}? Their account will be deactivated and they will no longer be able to sign in.`)) return;
    try {
      await api(`staff/${u.id}`, { method: "DELETE" });
      setNotice(`${u.firstName} ${u.lastName} has been removed.`);
      load();
    } catch (e) {
      alert((e as Error).message);
    }
  }

  async function submitTempPassword() {
    if (!resetTarget) return;
    setResetError(null);
    setResetSaving(true);
    try {
      const result = await api<{ tempPassword: string }>(`staff/${resetTarget.id}/setTempPassword`, { method: "POST", body: {} });
      setResetTarget(null);
      setNotice(`${resetTarget.firstName} ${resetTarget.lastName} can sign in with staff ID ${result.tempPassword}; they must change it at first login.`);
    } catch (e) {
      setResetError((e as Error).message);
    } finally {
      setResetSaving(false);
    }
  }

  function openRole(u: StaffUser) {
    setRoleTarget(u);
    setRoleValue(u.role);
    setRoleError(null);
  }

  async function saveRole() {
    if (!roleTarget) return;
    if (!roleValue || roleValue === roleTarget.role) { setRoleTarget(null); return; }
    setRoleError(null);
    setRoleSaving(true);
    try {
      await api(`staff/${roleTarget.id}`, { method: "PATCH", body: { role: roleValue } });
      setNotice(`${roleTarget.firstName} ${roleTarget.lastName}'s role is now ${roleValue.toLowerCase()}.`);
      setRoleTarget(null);
      load();
    } catch (e) {
      setRoleError((e as Error).message);
    } finally {
      setRoleSaving(false);
    }
  }

  // An admin can be assigned subjects/sections to teach on top of their
  // admin permissions ("Also teaches"), which reuses the same teacher-facing
  // fields (max periods, subjects, section picker's "teach in" framing)
  // that a plain TEACHER role already shows.
  const effectiveRole = form.role || editing?.role || "";
  const adminAlsoTeaches = effectiveRole === "ADMIN" && form.alsoTeaches === "true";
  const showTeachingFields = effectiveRole === "TEACHER" || adminAlsoTeaches;

  return (
    <div>
      <PageHeader
        title="Staff"
        subtitle="Teachers, administrators, bursars and the director."
        actions={canAddStaff ? <Button onClick={() => { setEditing(null); setForm({}); setSelectedSubjectIds([]); setSelectedSections([]); setOpen(true); }}><Icon name="plus" size={16} /> Add staff</Button> : undefined}
      />
      {error && <Alert tone="danger">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}
      {loading ? (
        <Spinner size={28} />
      ) : items.length === 0 ? (
        <EmptyState title="No staff" />
      ) : (
        <Card>
          {(["OWNER", "ADMIN", "BURSAR", "SECURITY", "TEACHER"] as const).flatMap((r) => {
            const rows = items.filter((u) => u.role === r);
            if (!rows.length) return [];
            return [
              <details key={r} open style={{ marginBottom: 10 }}>
                <summary
                  style={{
                    cursor: "pointer",
                    padding: "10px 12px",
                    borderRadius: 8,
                    background: "var(--duga-surface-2, #f4f6f9)",
                    fontWeight: 700,
                    fontSize: 14,
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    textTransform: "capitalize",
                  }}
                >
                  {r.toLowerCase()}
                  <span style={{ fontWeight: 400, fontSize: 12.5, color: "var(--duga-muted)", textTransform: "none" }}>
                    {rows.length}
                  </span>
                </summary>
                <div className="staff-roster" style={{ marginTop: 8 }}>
                  <Table headers={["Name", "Designation", "Email", "Staff no.", "Status", ""]}>
                    {rows.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            {u.avatarUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={u.avatarUrl} alt="" style={{ width: 34, height: 34, borderRadius: "50%", objectFit: "cover", border: "1px solid var(--duga-border)" }} />
                            ) : (
                              <div style={{ width: 34, height: 34, borderRadius: "50%", background: "linear-gradient(135deg, var(--duga-primary), var(--duga-gold))", color: "#fff", display: "grid", placeItems: "center", fontWeight: 700, fontSize: 12, flexShrink: 0 }}>
                                {`${u.firstName[0] ?? ""}${u.lastName[0] ?? ""}`.toUpperCase()}
                              </div>
                            )}
                            <span>{u.firstName} {u.lastName}</span>
                          </div>
                        </td>
                        <td data-label="Designation">{u.teacher?.designation ?? u.admin?.designation ?? "—"}</td>
                        <td data-label="Email">{u.email || "—"}</td>
                        <td data-label="Staff no.">{u.teacher?.staffNumber ?? u.admin?.staffNumber ?? "—"}</td>
                        <td data-label="Status"><Badge tone={u.status === "ACTIVE" ? "success" : "danger"}>{u.status}</Badge></td>
                        <td>
                          <div style={{ display: "flex", gap: 6 }}>
                            {currentRole === "OWNER" && u.role !== "OWNER" && (
                              <Button size="sm" variant="accent" onClick={() => openRole(u)}>Change role</Button>
                            )}
                            {canManage(u) && (
                              <Button size="sm" variant="ghost" onClick={() => { setResetTarget(u); setResetError(null); }}>
                                Reset password
                              </Button>
                            )}
                            {canManage(u) && <Button size="sm" variant="outline" onClick={() => openEdit(u)}>Edit</Button>}
                            {canManage(u) && u.role !== "OWNER" && (
                              <Button size="sm" variant="ghost" onClick={() => removeStaff(u)}>Remove</Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </Table>
                </div>
              </details>,
            ];
          })}
        </Card>
      )}

      <Modal open={open} onClose={() => { setOpen(false); setEditing(null); }} title={editing ? `Edit staff — ${editing.firstName} ${editing.lastName}` : "Add staff member"}>
        {!editing && <Alert tone="info" >Staff can sign in with email, phone, or staff ID.</Alert>}
        <div className="duga-form-grid" style={{ marginTop: 14 }}>
          {!editing ? (
            <>
              <Field label="Role" required>
                <Select value={form.role ?? ""} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                  <option value="">Select…</option>
                  <option value="TEACHER">Teacher</option>
                  <option value="SECURITY">Security</option>
                  {currentRole === "OWNER" && <option value="ADMIN">Admin</option>}
                  {currentRole === "OWNER" && <option value="BURSAR">Bursar</option>}
                </Select>
              </Field>
              {currentRole === "OWNER" && <Field label="Designation / role duty" hint="The school owner assigns Principal or Head Teacher signatory duties here.">
                <Select value={form.designation ?? ""} onChange={(e) => setForm({ ...form, designation: e.target.value })}>
                  <option value="">Select a role duty…</option>
                  <option value="Teacher">Teacher</option>
                  <option value="Class Teacher">Class Teacher</option>
                  <option value="Head Teacher">Head Teacher</option>
                  <option value="Head of School">Head of School</option>
                  <option value="Principal">Principal</option>
                  <option value="Senior Teacher">Senior Teacher</option>
                  {form.designation && !["Teacher", "Class Teacher", "Head Teacher", "Head of School", "Principal", "Senior Teacher"].includes(form.designation) && <option value={form.designation}>{form.designation}</option>}
                </Select>
              </Field>}
              <Field label="First name" required>
                <Input value={form.firstName ?? ""} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
              </Field>
              <Field label="Last name" required>
                <Input value={form.lastName ?? ""} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
              </Field>
              <Field label="Email">
                <Input type="email" value={form.email ?? ""} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </Field>
              <Field label="Phone">
                <Input value={form.phone ?? ""} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </Field>
              <Field label="Staff number">
                <Input value={form.staffNumber ?? ""} onChange={(e) => setForm({ ...form, staffNumber: e.target.value })} placeholder="Auto if empty" />
              </Field>
            </>
          ) : (
            <>
              {editing.role !== "OWNER" && (
                <Field label="Role" required>
                  <Select value={form.role ?? editing.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                    <option value="TEACHER">Teacher</option>
                    <option value="SECURITY">Security</option>
                    {currentRole === "OWNER" && <option value="ADMIN">Admin</option>}
                    {currentRole === "OWNER" && <option value="BURSAR">Bursar</option>}
                  </Select>
                </Field>
              )}
              {currentRole === "OWNER" && <Field label="Designation / role duty" hint="The school owner assigns Principal or Head Teacher signatory duties here.">
                <Select value={form.designation ?? ""} onChange={(e) => setForm({ ...form, designation: e.target.value })}>
                  <option value="">Select a role duty…</option>
                  <option value="Teacher">Teacher</option>
                  <option value="Class Teacher">Class Teacher</option>
                  <option value="Head Teacher">Head Teacher</option>
                  <option value="Head of School">Head of School</option>
                  <option value="Principal">Principal</option>
                  <option value="Senior Teacher">Senior Teacher</option>
                  {form.designation && !["Teacher", "Class Teacher", "Head Teacher", "Head of School", "Principal", "Senior Teacher"].includes(form.designation) && <option value={form.designation}>{form.designation}</option>}
                </Select>
              </Field>}
              <Field label="First name" required>
                <Input value={form.firstName ?? ""} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
              </Field>
              <Field label="Last name" required>
                <Input value={form.lastName ?? ""} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
              </Field>
              <Field label="Email">
                <Input type="email" value={form.email ?? ""} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="Leave empty if they use phone or staff ID" />
              </Field>
              <Field label="Status">
                <Select value={form.status ?? "ACTIVE"} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  {(["ACTIVE", "SUSPENDED", "DEACTIVATED"] as const).map((status) => (
                    <option key={status} value={status}>{status[0] + status.slice(1).toLowerCase()}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Phone">
                <Input value={form.phone ?? ""} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
              </Field>
              <Field label="Staff number">
                <Input value={form.staffNumber ?? ""} onChange={(e) => setForm({ ...form, staffNumber: e.target.value })} placeholder="Auto if empty" />
              </Field>
            </>
          )}
          {effectiveRole === "ADMIN" && (
            <div style={{ gridColumn: "1 / -1" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14 }}>
                <input
                  type="checkbox"
                  checked={form.alsoTeaches === "true"}
                  onChange={(e) => setForm({ ...form, alsoTeaches: e.target.checked ? "true" : "false" })}
                />
                Also teaches
              </label>
              <div style={{ fontSize: 12.5, color: "var(--duga-muted)", marginTop: 4, marginLeft: 24 }}>
                Keeps their admin permissions and additionally gives them a teacher profile — assign subjects and sections below.
              </div>
            </div>
          )}
          <Field label="Specialty">
            <Input value={form.specialty ?? ""} onChange={(e) => setForm({ ...form, specialty: e.target.value })} />
          </Field>
          {showTeachingFields && (
            <Field label="Max periods per day" hint="Used by the AI timetable generator to spread this teacher's periods out. Leave blank for no extra cap.">
              <Input type="number" min={1} max={12} value={form.maxPeriodsPerDay ?? ""} onChange={(e) => setForm({ ...form, maxPeriodsPerDay: e.target.value })} placeholder="No cap" />
            </Field>
          )}
          {editing && (editing.teacher || editing.admin) && (
            <Field label="Report card signature" hint="Upload a clear signature image. The app removes the paper background and stores black ink for report card signatories.">
              <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                {(editing.teacher?.signatureUrl || editing.admin?.signatureUrl) && <img src={editing.teacher?.signatureUrl || editing.admin?.signatureUrl || ""} alt="Staff signature" style={{ height: 42, width: 150, objectFit: "contain", border: "1px solid var(--duga-border)", borderRadius: 6 }} />}
                <label className="duga-btn duga-btn--outline duga-btn--sm" style={{ cursor: "pointer", margin: 0 }}>
                  <input type="file" accept="image/jpeg,image/png,image/webp" style={{ display: "none" }} onChange={(e) => uploadStaffSignature(e.target.files?.[0])} />
                  {uploadingSignature ? "Uploading…" : "Upload / replace signature"}
                </label>
              </div>
            </Field>
          )}
          {(showTeachingFields || (currentRole === "OWNER" && [form.role, editing?.role].some((role) => role === "ADMIN" || role === "BURSAR"))) && (
            <div className="staff-subject-picker">
              <div className="staff-subject-picker__heading">
                <span>School sections</span>
                <small>{showTeachingFields ? "Choose where this teacher is allowed to teach." : "Choose the sections this staff account can access. Leave both unassigned for full-school access."}</small>
              </div>
              <div className="staff-subject-picker__grid staff-section-picker">
                {sections.map((schoolSection) => {
                  const selected = selectedSections.some(value => value.trim().toLowerCase() === schoolSection.trim().toLowerCase());
                  return (
                    <button key={schoolSection} type="button" className={`staff-subject-picker__option${selected ? " is-selected" : ""}`}
                      onClick={() => {
                        setSelectedSections((current) => selected ? current.filter((item) => item.trim().toLowerCase() !== schoolSection.trim().toLowerCase()) : [...current, schoolSection]);
                        if (selected && showTeachingFields) setSelectedSubjectIds((ids) => ids.filter((id) => subjects.find((subject) => subject.id === id)?.section.trim().toLowerCase() !== schoolSection.trim().toLowerCase()));
                      }} aria-pressed={selected}>
                      <span>{schoolSection[0] + schoolSection.slice(1).toLowerCase()}</span>
                      <Badge tone="neutral">{selected ? "Assigned" : "Not assigned"}</Badge>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {showTeachingFields && (
            <div className="staff-subject-picker">
              <div className="staff-subject-picker__heading">
                <span>Teaching subjects</span>
                <small>Record the subjects this teacher can teach. To assign them to a specific class, open that class in Classes.</small>
              </div>
              {subjects.length === 0 ? <Alert tone="warning">Add subjects in Classes first.</Alert> : (
                <div className="staff-subject-picker__grid">
                  {subjects.filter((subject) => selectedSections.some(value => value.trim().toLowerCase() === subject.section.trim().toLowerCase()) || selectedSubjectIds.includes(subject.id)).map((subject) => {
                    const selected = selectedSubjectIds.includes(subject.id);
                    return (
                      <button
                        key={subject.id}
                        type="button"
                        className={`staff-subject-picker__option${selected ? " is-selected" : ""}`}
                        onClick={() => setSelectedSubjectIds((ids) => selected ? ids.filter((id) => id !== subject.id) : [...ids, subject.id])}
                        aria-pressed={selected}
                      >
                        <span>{subject.name}</span><Badge tone={subject.section === "PRIMARY" ? "info" : "accent"}>{subject.section.toLowerCase()}</Badge>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          {!editing && <Alert tone="info">Initial password will be the staff ID shown after creation.</Alert>}
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 18 }}>
          <Button variant="ghost" onClick={() => { setOpen(false); setEditing(null); }}>Cancel</Button>
          <Button onClick={save} loading={saving}>{editing ? "Save changes" : "Add staff"}</Button>
        </div>
      </Modal>

      <Modal open={!!resetTarget} onClose={() => setResetTarget(null)} title={resetTarget ? `Reset password — ${resetTarget.firstName} ${resetTarget.lastName}` : ""}>
        <Alert tone="info">
          The staff ID will be reset as the temporary password. They can sign in with their staff ID, email, or phone, then must change the password.
        </Alert>
        <div style={{ marginTop: 14 }}>
          {resetError && <Alert tone="danger">{resetError}</Alert>}
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 18 }}>
          <Button variant="ghost" onClick={() => setResetTarget(null)}>Cancel</Button>
          <Button onClick={submitTempPassword} loading={resetSaving}>Reset to staff ID</Button>
        </div>
      </Modal>

      <Modal open={!!roleTarget} onClose={() => setRoleTarget(null)} title={roleTarget ? `Change role — ${roleTarget.firstName} ${roleTarget.lastName}` : ""}>
        <Alert tone="info">
          The role controls what this staff member can do: teachers manage classes and learning, admins run the school,
          and bursars are limited to fees and finance. Their sections and subjects are managed in Edit.
        </Alert>
        <div style={{ marginTop: 14 }}>
          <Field label="New role" required>
            <Select value={roleValue} onChange={(e) => setRoleValue(e.target.value)}>
              <option value="TEACHER">Teacher</option>
              <option value="SECURITY">Security</option>
              <option value="ADMIN">Admin</option>
              <option value="BURSAR">Bursar</option>
            </Select>
          </Field>
          {roleError && <Alert tone="danger">{roleError}</Alert>}
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 18 }}>
          <Button variant="ghost" onClick={() => setRoleTarget(null)}>Cancel</Button>
          <Button onClick={saveRole} loading={roleSaving} disabled={!roleValue || roleValue === roleTarget?.role}>Save role</Button>
        </div>
      </Modal>
    </div>
  );
}
