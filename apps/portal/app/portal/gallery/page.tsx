"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader, Card, Field, Input, Select, Button, Alert, Spinner, EmptyState, Badge } from "@duga/ui";
import { api } from "@/lib/client/api";

interface GalleryItem {
  id: string;
  title: string;
  category: string;
  section: string;
  url: string;
  alt: string | null;
  createdAt: string;
}

const CATEGORIES = ["Students", "Campus", "Facilities", "Events", "Hostel"];
const SECTIONS = [
  { value: "BOTH", label: "Both schools" },
  { value: "PRIMARY", label: "Prime Rose (Primary) only" },
  { value: "SECONDARY", label: "Unicorn Cosmopolitan (Secondary) only" },
];

export default function GalleryAdminPage() {
  const [items, setItems] = useState<GalleryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Students");
  const [section, setSection] = useState("BOTH");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [show, setShow] = useState<"ALL" | "PRIMARY" | "SECONDARY">("ALL");
  const visible = show === "ALL" ? items : items.filter((g) => g.section === show || g.section === "BOTH");

  const load = useCallback(() => {
    api<{ items: GalleryItem[] }>("gallery")
      .then((d) => setItems(d.items))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function upload() {
    if (!file) {
      alert("Choose an image first.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: form });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Upload failed");
      const url = json.data.url as string;

      await api("gallery", {
        method: "POST",
        body: { url, title: title || file.name, category, section, alt: title || file.name },
      });
      setTitle("");
      setFile(null);
      setPreview(null);
      setSection("BOTH");
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setSaving(false);
    }
  }

  async function remove(id: string) {
    if (!confirm("Remove this photo from the website gallery?")) return;
    try {
      await api(`gallery/${id}`, { method: "DELETE" });
      load();
    } catch (e) {
      alert((e as Error).message);
    }
  }

  async function saveEdit(g: GalleryItem) {
    try {
      await api(`gallery/${g.id}`, { method: "PATCH", body: { title: editingTitle, category: editingCategory, section: editingSection } });
      setEditing(null);
      load();
    } catch (e) {
      alert((e as Error).message);
    }
  }

  const [editing, setEditing] = useState<GalleryItem | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [editingCategory, setEditingCategory] = useState("Students");
  const [editingSection, setEditingSection] = useState("BOTH");

  return (
    <div>
      <PageHeader
        title="Website gallery"
        subtitle="Exactly the photos on the website's Gallery page. Upload, caption, move between schools or remove them here — the website updates straight away."
      />
      {error && <Alert tone="danger">{error}</Alert>}

      <Card title="Upload a new photo" style={{ marginBottom: 28 }}>
        <div className="duga-form-grid">
          <Field label="Photo title" hint="Shown as the caption on the website.">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Morning assembly" />
          </Field>
          <Field label="Category">
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field label="School" hint="Which website(s) this photo appears on.">
            <Select value={section} onChange={(e) => setSection(e.target.value)}>
              {SECTIONS.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="Image file" hint="JPG, PNG, WebP or GIF up to 8MB.">
          <input
            type="file"
            accept="image/*"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setFile(f);
              setPreview(f ? URL.createObjectURL(f) : null);
            }}
          />
        </Field>
        {preview && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="Preview" style={{ width: "100%", maxWidth: 220, borderRadius: 12, marginTop: 8, border: "1px solid var(--duga-border)" }} />
        )}
        <div style={{ marginTop: 16 }}>
          <Button onClick={upload} loading={saving} disabled={!file}>
            Upload photo
          </Button>
        </div>
      </Card>

      {loading ? (
        <Spinner size={28} />
      ) : items.length === 0 ? (
        <EmptyState title="No photos yet" hint="The website gallery is empty. Upload the first photo above." />
      ) : (
        <>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
          <span style={{ fontSize: 13, fontWeight: 700 }}>Show:</span>
          {([["ALL", "All photos"], ["PRIMARY", "Prime Rose website"], ["SECONDARY", "Unicorn Cosmopolitan website"]] as const).map(([v, label]) => (
            <Button key={v} size="sm" variant={show === v ? "primary" : "outline"} onClick={() => setShow(v)}>{label}</Button>
          ))}
          <span style={{ fontSize: 12.5, color: "var(--duga-muted)" }}>{visible.length} photo{visible.length === 1 ? "" : "s"}</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 18 }}>
          {visible.map((g) => (
            <Card key={g.id} style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={g.url}
                alt={g.alt ?? g.title}
                style={{ width: "100%", aspectRatio: "4 / 3", objectFit: "cover", borderRadius: 10, background: "var(--duga-surface)" }}
              />
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <div style={{ minWidth: 0 }}>
                  {editing?.id === g.id ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 180 }}>
                      <Input value={editingTitle} onChange={(e) => setEditingTitle(e.target.value)} />
                      <Select value={editingCategory} onChange={(e) => setEditingCategory(e.target.value)}>
                        {CATEGORIES.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </Select>
                      <Select value={editingSection} onChange={(e) => setEditingSection(e.target.value)}>
                        {SECTIONS.map((s) => (
                          <option key={s.value} value={s.value}>{s.label}</option>
                        ))}
                      </Select>
                      <div style={{ display: "flex", gap: 6 }}>
                        <Button size="sm" variant="accent" onClick={() => saveEdit(g)}>Save</Button>
                        <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: "var(--duga-primary-ink)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{g.title}</div>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                        <Badge tone="accent">{g.category}</Badge>
                        <Badge tone={g.section === "PRIMARY" ? "info" : g.section === "SECONDARY" ? "success" : "neutral"}>
                          {g.section === "PRIMARY" ? "Prime Rose" : g.section === "SECONDARY" ? "Unicorn Cosmopolitan" : "Both"}
                        </Badge>
                      </div>
                    </>
                  )}
                </div>
                {editing?.id !== g.id && (
                  <div style={{ display: "flex", gap: 6 }}>
                    <Button size="sm" variant="outline" onClick={() => { setEditing(g); setEditingTitle(g.title); setEditingCategory(g.category); setEditingSection(g.section); }}>Edit</Button>
                    <Button size="sm" variant="danger" onClick={() => remove(g.id)}>Remove</Button>
                  </div>
                )}
              </div>
            </Card>
          ))}
        </div>
        </>
      )}
    </div>
  );
}
