"use client";

import { useCallback, useEffect, useState } from "react";
import { PageHeader, Card, Field, Input, Select, Textarea, Button, Badge, Alert, Spinner, EmptyState } from "@duga/ui";
import { api } from "@/lib/client/api";
import LessonEditor from "@/components/LessonEditor";
import { ImageField } from "@/components/ImageField";

interface NewsItem {
  id: string;
  slug: string;
  title: string;
  category: string;
  excerpt: string;
  body: string[] | { html: string };
  coverUrl: string | null;
  isPublished: boolean;
  publishedAt: string | null;
}

const CATEGORIES = ["Announcement", "Achievement", "Events", "Facilities", "Academic"];

const emptyForm = {
  id: "",
  title: "",
  category: "Announcement",
  excerpt: "",
  body: "",
  coverUrl: "",
  isPublished: true,
};

export default function NewsAdminPage() {
  const [items, setItems] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ ...emptyForm });
  const [editing, setEditing] = useState(false);
  // Whether the create/edit card is shown at all — previously this was
  // inferred from `editing || form.title`, which meant clicking "New post"
  // (which resets to an EMPTY title) never actually revealed the form.
  const [formOpen, setFormOpen] = useState(false);

  const load = useCallback(() => {
    api<{ items: NewsItem[] }>("news")
      .then((d) => setItems(d.items))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function startEdit(item?: NewsItem) {
    if (!item) {
      setForm({ ...emptyForm });
      setEditing(false);
      setFormOpen(true);
      return;
    }
    setForm({
      id: item.id,
      title: item.title,
      category: item.category,
      excerpt: item.excerpt,
      body: Array.isArray(item.body) ? item.body.map(text => "<p>" + text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;") + "</p>").join("") : item.body.html,
      coverUrl: item.coverUrl ?? "",
      isPublished: item.isPublished,
    });
    setEditing(true);
    setFormOpen(true);
  }

  function closeForm() {
    setForm({ ...emptyForm });
    setEditing(false);
    setFormOpen(false);
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const body = { html: form.body };
      const payload = {
        title: form.title,
        category: form.category,
        excerpt: form.excerpt,
        body,
        coverUrl: form.coverUrl || undefined,
        isPublished: form.isPublished,
      };
      if (editing) {
        await api(`news/${form.id}`, { method: "PATCH", body: payload });
      } else {
        await api("news", { method: "POST", body: payload });
      }
      closeForm();
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save post");
    } finally {
      setSaving(false);
    }
  }

  async function togglePublish(item: NewsItem) {
    try {
      await api(`news/${item.id}/${item.isPublished ? "unpublish" : "publish"}`, { method: "POST", body: {} });
      load();
    } catch (e) {
      alert((e as Error).message);
    }
  }

  async function remove(id: string) {
    if (!confirm("Delete this news post permanently?")) return;
    try {
      await api(`news/${id}`, { method: "DELETE" });
      if (form.id === id) closeForm();
      load();
    } catch (e) {
      alert((e as Error).message);
    }
  }

  return (
    <div>
      <PageHeader
        title="News & announcements"
        subtitle="Write and publish news that appears on the public website news page."
        actions={
          <Button variant="outline" onClick={() => (formOpen ? closeForm() : startEdit())}>
            {formOpen ? "Cancel" : "New post"}
          </Button>
        }
      />
      {error && <Alert tone="danger">{error}</Alert>}

      {formOpen && (
        <Card title={editing ? "Edit post" : "New post"} style={{ marginBottom: 28 }}>
          <div className="duga-form-grid">
            <Field label="Title" required>
              <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. BECE 2025 results are out" />
            </Field>
            <Field label="Category">
              <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Cover image (optional)" hint="Shown on the news card and at the top of the full story.">
            <ImageField value={form.coverUrl} onChange={(v) => setForm({ ...form, coverUrl: v })} uploadPurpose="news" />
          </Field>
          <Field label="Excerpt" hint="Short summary shown on cards.">
            <Textarea value={form.excerpt} onChange={(e) => setForm({ ...form, excerpt: e.target.value })} rows={2} placeholder="A one or two sentence summary..." />
          </Field>
          <Field label="Body" hint="Format your story and insert images at the cursor. Select images to resize or remove them.">
            <LessonEditor value={form.body} onChange={(body) => setForm(current => ({ ...current, body }))} uploadPurpose="news" />
          </Field>
          <div style={{ display: "flex", gap: 12, alignItems: "center", marginBottom: 16 }}>
            <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14, cursor: "pointer" }}>
              <input type="checkbox" checked={form.isPublished} onChange={(e) => setForm({ ...form, isPublished: e.target.checked })} />
              Publish immediately
            </label>
          </div>
          <Button onClick={save} loading={saving} disabled={!form.title}>
            {editing ? "Save changes" : "Create post"}
          </Button>
        </Card>
      )}

      {loading ? (
        <Spinner size={28} />
      ) : items.length === 0 ? (
        <EmptyState title="No news yet" hint="Write your first announcement above — it will appear on the website news page." />
      ) : (
        items.map((item) => (
          <Card key={item.id} style={{ marginBottom: 16, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <h3 style={{ fontSize: 16, color: "var(--duga-primary-ink)", margin: 0 }}>{item.title}</h3>
                <Badge tone={item.isPublished ? "success" : "neutral"}>{item.isPublished ? "Published" : "Draft"}</Badge>
                <Badge tone="accent">{item.category}</Badge>
              </div>
              <div style={{ fontSize: 12.5, color: "var(--duga-muted)", marginTop: 4 }}>
                {item.publishedAt ? new Date(item.publishedAt).toLocaleDateString() : "Not yet published"} · /news/{item.slug}
              </div>
              <p style={{ fontSize: 13.5, color: "var(--duga-ink-2)", margin: "8px 0 0" }}>{item.excerpt}</p>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <Button size="sm" variant="outline" onClick={() => startEdit(item)}>Edit</Button>
              <Button size="sm" variant="ghost" onClick={() => togglePublish(item)}>{item.isPublished ? "Unpublish" : "Publish"}</Button>
              <Button size="sm" variant="danger" onClick={() => remove(item.id)}>Delete</Button>
            </div>
          </Card>
        ))
      )}
    </div>
  );
}
