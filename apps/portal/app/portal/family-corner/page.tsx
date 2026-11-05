"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { PageHeader, Card, Badge, Alert, Spinner, EmptyState, Button, Modal, Field, Input, Select, Icon } from "@duga/ui";
import { api } from "@/lib/client/api";

const DocumentViewerModal = dynamic(() => import("@/components/DocumentViewer").then((m) => m.DocumentViewerModal), { ssr: false });
const LessonEditor = dynamic(() => import("@/components/LessonEditor"), { ssr: false, loading: () => <div style={{ padding: 18 }}>Loading editor…</div> });

interface Category { key: string; label: string }
interface ContentItem {
  id: string; category: string; title: string; body: string; imageUrl: string | null;
  attachmentUrl: string | null; attachmentName: string | null; isPublished: boolean; createdAt: string;
}

const CATEGORY_ICON = ["🍲", "💛", "🩺", "📚", "🎨", "📝"];
function plainText(html: unknown) {
  const content = typeof html === "string" ? html : "";
  if (typeof document === "undefined") return content.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  const node = document.createElement("div"); node.innerHTML = content; return node.textContent?.replace(/\s+/g, " ").trim() ?? "";
}

export default function FamilyCornerPage() {
  const [role, setRole] = useState("");
  const [items, setItems] = useState<ContentItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState("ALL");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ContentItem | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [openItem, setOpenItem] = useState<ContentItem | null>(null);
  const [viewerDoc, setViewerDoc] = useState<{ url: string; name: string } | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [categoryName, setCategoryName] = useState("");
  const [savingCategory, setSavingCategory] = useState(false);
  const docRef = useRef<HTMLInputElement>(null);
  const isManager = role === "OWNER" || role === "ADMIN";

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await api<{ role: string; items: ContentItem[]; categories: Category[] }>("familyCorner");
      setRole(typeof d.role === "string" ? d.role : "PARENT");
      setItems(Array.isArray(d.items) ? d.items.filter((item) => item && typeof item.id === "string").map((item) => ({
        ...item,
        category: typeof item.category === "string" ? item.category : "OTHER",
        title: typeof item.title === "string" ? item.title : "Family Corner post",
        body: typeof item.body === "string" ? item.body : "",
        imageUrl: typeof item.imageUrl === "string" ? item.imageUrl : null,
        attachmentUrl: typeof item.attachmentUrl === "string" ? item.attachmentUrl : null,
        attachmentName: typeof item.attachmentName === "string" ? item.attachmentName : null,
        isPublished: item.isPublished === true,
      })) : []);
      setCategories(Array.isArray(d.categories) ? d.categories.filter((category) => category && typeof category.key === "string" && typeof category.label === "string") : []);
      setError(null);
    } catch (e) { setError((e as Error).message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  function openCreate() {
    setEditing(null);
    setForm({ category: categories[0]?.key ?? "", body: "", isPublished: "true" });
    setOpen(true);
  }
  function openEdit(item: ContentItem) {
    setEditing(item);
    setForm({ category: item.category, title: item.title, body: item.body, imageUrl: item.imageUrl ?? "", attachmentUrl: item.attachmentUrl ?? "", attachmentName: item.attachmentName ?? "", isPublished: String(item.isPublished) });
    setOpen(true);
  }
  async function uploadAttachment(file: File | undefined) {
    if (!file) return;
    setUploadingDoc(true);
    try {
      const fd = new FormData(); fd.append("file", file);
      const res = await fetch("/api/upload?purpose=family-corner-doc", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Upload failed");
      setForm((f) => ({ ...f, attachmentUrl: json.data.url, attachmentName: file.name }));
    } catch (e) { alert((e as Error).message); }
    finally { setUploadingDoc(false); if (docRef.current) docRef.current.value = ""; }
  }
  async function save() {
    if (!plainText(form.body ?? "")) return alert("Add some content before saving.");
    setSaving(true);
    try {
      const body = { ...form, isPublished: form.isPublished === "true" };
      if (editing) await api(`familyCorner/${editing.id}`, { method: "PATCH", body });
      else await api("familyCorner", { method: "POST", body });
      setOpen(false); await load();
    } catch (e) { alert((e as Error).message); }
    finally { setSaving(false); }
  }
  async function remove(item: ContentItem) {
    if (!confirm(`Delete “${item.title}”?`)) return;
    try { await api(`familyCorner/${item.id}`, { method: "DELETE" }); await load(); }
    catch (e) { alert((e as Error).message); }
  }
  async function addCategory() {
    if (!categoryName.trim()) return;
    setSavingCategory(true);
    try {
      const result = await api<Category[]>("familyCorner/addCategory", { method: "POST", body: { label: categoryName.trim() } });
      setCategories(result); setCategoryName("");
    } catch (e) { alert((e as Error).message); }
    finally { setSavingCategory(false); }
  }
  async function editCategory(category: Category) {
    const label = window.prompt("Edit category name", category.label)?.trim();
    if (!label || label === category.label) return;
    setSavingCategory(true);
    try {
      const result = await api<Category[]>("familyCorner/updateCategory", { method: "POST", body: { key: category.key, label } });
      setCategories(result);
    } catch (e) { alert((e as Error).message); }
    finally { setSavingCategory(false); }
  }
  async function deleteCategory(category: Category) {
    if (!confirm(`Delete category “${category.label}”?`)) return;
    try {
      const result = await api<Category[]>("familyCorner/deleteCategory", { method: "POST", body: { key: category.key } });
      setCategories(result); if (activeCategory === category.key) setActiveCategory("ALL");
    } catch (e) { alert((e as Error).message); }
  }

  if (error) return <Alert tone="danger">{error}</Alert>;
  const filtered = activeCategory === "ALL" ? items : items.filter((item) => item.category === activeCategory);
  const categoryLabel = (key: string) => categories.find((category) => category.key === key)?.label ?? (typeof key === "string" ? key.replace(/_/g, " ") : "Other");
  const categoryIcon = (key: string) => CATEGORY_ICON[Math.max(0, categories.findIndex((category) => category.key === key)) % CATEGORY_ICON.length];

  return <div>
    <PageHeader title="Family Corner" subtitle={isManager ? "Create posts for families." : "Family news, ideas, and activities."} actions={isManager ? <Button onClick={openCreate}><Icon name="plus" size={16} /> Add post</Button> : undefined} />
    {isManager && <Card title="Categories" style={{ marginBottom: 16 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        {categories.map((category) => <span key={category.key} style={{ display: "inline-flex", alignItems: "center", gap: 6, border: "1px solid var(--duga-border)", borderRadius: 999, padding: "5px 9px", fontSize: 13 }}>
          {category.label}<button type="button" aria-label={`Edit ${category.label}`} title="Edit category" onClick={() => void editCategory(category)} disabled={savingCategory} style={{ border: 0, background: "transparent", color: "var(--duga-primary)", cursor: "pointer", fontSize: 12, fontWeight: 700 }}>Edit</button><button type="button" aria-label={`Delete ${category.label}`} onClick={() => deleteCategory(category)} style={{ border: 0, background: "transparent", color: "#b42318", cursor: "pointer", fontSize: 16 }}>×</button>
        </span>)}
        <div style={{ display: "flex", gap: 8, flex: "1 1 260px", maxWidth: 380 }}>
          <Input aria-label="New category name" value={categoryName} onChange={(e) => setCategoryName(e.target.value)} placeholder="New category" />
          <Button variant="outline" loading={savingCategory} onClick={addCategory}>Add</Button>
        </div>
      </div>
      <div style={{ color: "var(--duga-muted)", fontSize: 12, marginTop: 8 }}>Categories with posts can be deleted after their posts are moved or removed.</div>
    </Card>}

    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 20 }}>
      <Button size="sm" variant={activeCategory === "ALL" ? "accent" : "outline"} onClick={() => setActiveCategory("ALL")}>All</Button>
      {categories.map((category, index) => <Button key={category.key} size="sm" variant={activeCategory === category.key ? "accent" : "outline"} onClick={() => setActiveCategory(category.key)}>{CATEGORY_ICON[index % CATEGORY_ICON.length]} {category.label}</Button>)}
    </div>

    {loading ? <Spinner size={28} /> : filtered.length === 0 ? <EmptyState title="Nothing here yet" hint={isManager ? "Add a post to get started." : "Check back soon for new posts."} /> :
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 260px), 1fr))", gap: 16 }}>
        {filtered.map((item) => <Card key={item.id} className="classes-card">
          {item.imageUrl && <img src={item.imageUrl} alt={item.title} style={{ width: "100%", height: 150, objectFit: "cover", borderRadius: 8, marginBottom: 10 }} />}
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 6 }}><Badge tone="accent">{categoryIcon(item.category)} {categoryLabel(item.category)}</Badge>{isManager && !item.isPublished && <Badge tone="neutral">Draft</Badge>}</div>
          <strong style={{ fontSize: 15, lineHeight: 1.3, display: "block", marginBottom: 6 }}>{item.title}</strong>
          <p style={{ fontSize: 13, color: "var(--duga-muted)", margin: "0 0 10px", display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{plainText(item.body)}</p>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}><Button size="sm" variant="outline" onClick={() => setOpenItem(item)}>Read post</Button>
            {item.attachmentUrl && <Button size="sm" variant="outline" onClick={() => setViewerDoc({ url: item.attachmentUrl!, name: item.attachmentName || item.title })}><Icon name="assignment" size={14} /> {item.attachmentName || "File"}</Button>}
            {isManager && <><Button size="sm" variant="ghost" onClick={() => openEdit(item)}>Edit</Button><Button size="sm" variant="ghost" onClick={() => remove(item)}>Delete</Button></>}
          </div>
        </Card>)}
      </div>}

    <Modal open={!!openItem} onClose={() => setOpenItem(null)} title={openItem?.title ?? ""} wide>
        {openItem && <>{openItem.imageUrl && <img src={openItem.imageUrl} alt={openItem.title} style={{ width: "100%", maxHeight: 300, objectFit: "cover", borderRadius: 8, marginBottom: 14 }} />}<Badge tone="accent">{categoryIcon(openItem.category)} {categoryLabel(openItem.category)}</Badge><div className="lesson-content-html" style={{ marginTop: 14 }} dangerouslySetInnerHTML={{ __html: typeof openItem.body === "string" ? openItem.body : "" }} />
        {openItem.attachmentUrl && <Button style={{ marginTop: 12 }} variant="outline" size="sm" onClick={() => setViewerDoc({ url: openItem.attachmentUrl!, name: openItem.attachmentName || openItem.title })}><Icon name="assignment" size={14} /> Open {openItem.attachmentName || "attachment"}</Button>}</>}
    </Modal>
    {viewerDoc && <DocumentViewerModal url={viewerDoc.url} name={viewerDoc.name} onClose={() => setViewerDoc(null)} />}

    <Modal open={open} onClose={() => setOpen(false)} title={editing ? "Edit post" : "New post"} wide>
      <Field label="Category" required><Select value={form.category ?? ""} onChange={(e) => setForm({ ...form, category: e.target.value })}>{categories.map((category) => <option key={category.key} value={category.key}>{category.label}</option>)}</Select></Field>
      <Field label="Title" required><Input value={form.title ?? ""} onChange={(e) => setForm({ ...form, title: e.target.value })} /></Field>
      <Field label="Cover image URL"><Input value={form.imageUrl ?? ""} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} placeholder="https://…" /></Field>
      <Field label="Post content" required hint="Format text, add headings, colors, pictures, and alignment in the editor."><LessonEditor value={form.body ?? ""} onChange={(html) => setForm((f) => ({ ...f, body: html }))} imageContext="a family-friendly school community post" placeholder="Write your post…" uploadPurpose="family-corner-image" /></Field>
      <Field label="Attachment (optional)">
        {form.attachmentUrl ? <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5 }}><Icon name="assignment" size={16} /> {form.attachmentName || "Document"}<Button type="button" variant="ghost" size="sm" onClick={() => setForm((f) => ({ ...f, attachmentUrl: "", attachmentName: "" }))}>Remove</Button></div> : <Button type="button" variant="outline" size="sm" loading={uploadingDoc} onClick={() => docRef.current?.click()}><Icon name="assignment" size={14} /> Attach PDF/Word</Button>}
        <input ref={docRef} type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" style={{ display: "none" }} onChange={(e) => uploadAttachment(e.target.files?.[0])} />
      </Field>
      <Field label="Status"><Select value={form.isPublished ?? "true"} onChange={(e) => setForm({ ...form, isPublished: e.target.value })}><option value="true">Published</option><option value="false">Draft</option></Select></Field>
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 10, marginTop: 18 }}><Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={save} loading={saving}>Save post</Button></div>
    </Modal>
  </div>;
}
