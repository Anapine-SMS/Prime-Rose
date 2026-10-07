"use client";

import { useEffect, useMemo, useState } from "react";
import { Card, PageHeader, Field, Input, Select, Textarea, Button, Alert, Spinner, Badge } from "@duga/ui";
import {
  SITE_BRANDS,
  SITE_BRAND_LABELS,
  SITE_DEFAULTS,
  SITE_SCHEMA,
  type BlockCard,
  type BlockFieldDef,
  type BlockSection,
  type BlockSectionDef,
  type BlockValue,
  type SiteBlocks,
  type SiteBrand,
} from "@duga/core";
import { api } from "@/lib/client/api";
import { ImageField } from "@/components/ImageField";

// ---------------------------------------------------------------------------
// Website content editor. Organised exactly like the website:
//   School → Page → Section → fields and cards.
// Everything shown here is what that school's page renders — nothing more.
// ---------------------------------------------------------------------------

interface SiteContent {
  site: SiteBlocks;
}

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");
const BRAND_LOGOS: Record<SiteBrand, string> = { PRIMARY: "/images/logo-prime-rose.png", SECONDARY: "/images/logo-unicorn.png" };
const BRAND_QUERY: Record<SiteBrand, string> = { PRIMARY: "prime-rose", SECONDARY: "unicorn" };

function newId(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function emptyValue(f: BlockFieldDef): string | string[] {
  if (f.type === "list") return [];
  if (f.type === "select") return f.options?.[0] ?? "";
  if (f.type === "toggle") return "on";
  return "";
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

/** A short read-only glimpse of the saved or edited copy in a collapsed section. */
function sectionPreview(def: BlockSectionDef, section: BlockSection): string {
  const parts: string[] = [];
  for (const field of def.fields) {
    const value = section.values[field.key];
    if (field.type === "cards") {
      const cards = Array.isArray(value) ? value as BlockCard[] : [];
      if (cards.length) {
        const titleField = field.cardFields?.find((f) => f.type === "text" || f.type === "area");
        const firstTitle = titleField ? String(cards[0]?.[titleField.key] ?? "").trim() : "";
        parts.push(`${cards.length} ${field.cardLabel ?? "items"}${firstTitle ? ` · ${firstTitle}` : ""}`);
      }
      continue;
    }
    if (field.type === "image") {
      if (typeof value === "string" && value.trim()) parts.push(`${field.label}: ${value.split(/[\\/]/).pop()}`);
      continue;
    }
    const text = Array.isArray(value) ? value.filter(Boolean).slice(0, 2).join(", ") : typeof value === "string" ? value.trim() : "";
    if (field.type === "toggle") parts.push(`${field.label}: ${text === "off" ? "Hidden" : "Shown"}`);
    else if (text) parts.push(`${field.label}: ${text.replace(/\s+/g, " ")}`);
    if (parts.length >= 3) break;
  }
  return parts.map((part) => part.length > 100 ? `${part.slice(0, 97)}…` : part).join("  ·  ") || "No content entered yet";
}

// ---- single field ---------------------------------------------------------

function FieldInput({ def, value, onChange }: { def: BlockFieldDef; value: string | string[]; onChange: (v: string | string[]) => void }) {
  const text = Array.isArray(value) ? value.join("\n") : value ?? "";
  switch (def.type) {
    case "area":
      return <Textarea rows={Math.min(10, Math.max(3, Math.ceil(text.length / 90)))} value={text} onChange={(e) => onChange(e.target.value)} />;
    case "list":
      return (
        <Textarea
          rows={Math.min(14, Math.max(4, (Array.isArray(value) ? value.length : 0) + 1))}
          value={text}
          onChange={(e) => onChange(e.target.value.split("\n"))}
          onBlur={(e) => onChange(e.target.value.split("\n").map((s) => s.trim()).filter(Boolean))}
        />
      );
    case "image":
      return <ImageField value={text} onChange={onChange} />;
    case "select":
      return (
        <Select value={text} onChange={(e) => onChange(e.target.value)}>
          {(def.options ?? []).map((o) => (
            <option key={o} value={o}>{o}</option>
          ))}
        </Select>
      );
    case "toggle":
      return (
        <label className="wce-switch">
          <input type="checkbox" checked={text !== "off"} onChange={(e) => onChange(e.target.checked ? "on" : "off")} />
          <span>{text !== "off" ? "Shown" : "Hidden"}</span>
        </label>
      );
    case "link":
      return <Input value={text} placeholder="/apply" onChange={(e) => onChange(e.target.value)} />;
    default:
      return <Input value={text} onChange={(e) => onChange(e.target.value)} />;
  }
}

// ---- card list ------------------------------------------------------------

function CardsEditor({ def, cards, onChange }: { def: BlockFieldDef; cards: BlockCard[]; onChange: (cards: BlockCard[]) => void }) {
  const fields = def.cardFields ?? [];
  const label = def.cardLabel ?? "card";
  const max = def.maxCards ?? 40;
  const summaryKey = fields.find((f) => f.type === "text" || f.type === "area")?.key;

  const update = (i: number, key: string, v: string | string[]) => onChange(cards.map((c, idx) => (idx === i ? { ...c, [key]: v } : c)));
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= cards.length) return;
    const next = [...cards];
    [next[i], next[j]] = [next[j]!, next[i]!];
    onChange(next);
  };
  const remove = (i: number) => {
    const name = summaryKey ? String(cards[i]?.[summaryKey] ?? "").slice(0, 40) : "";
    if (confirm(`Delete this ${label}${name ? ` (“${name}”)` : ""}?`)) onChange(cards.filter((_, idx) => idx !== i));
  };
  const duplicate = (i: number) => onChange([...cards.slice(0, i + 1), { ...clone(cards[i]!), id: newId() }, ...cards.slice(i + 1)]);
  const add = () => {
    const card: BlockCard = { id: newId() };
    for (const f of fields) card[f.key] = emptyValue(f);
    onChange([...cards, card]);
  };

  return (
    <div className="wce-cards">
      {cards.length === 0 && <p className="wce-muted">No {label}s yet — nothing is shown here on the website.</p>}
      {cards.map((c, i) => {
        const summary = summaryKey ? String(c[summaryKey] ?? "") : "";
        const thumb = fields.find((f) => f.type === "image");
        const thumbUrl = thumb ? String(c[thumb.key] ?? "") : "";
        return (
          <div key={c.id} className="wce-card">
            <div className="wce-card__head">
              <span className="wce-card__num">{i + 1}</span>
              {thumbUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={thumbUrl} alt="" className="wce-card__thumb" />
              )}
              <strong className="wce-card__title">{summary || `${label[0]!.toUpperCase()}${label.slice(1)} ${i + 1}`}</strong>
              <div className="wce-card__tools">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} title="Move up" aria-label="Move up">↑</button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === cards.length - 1} title="Move down" aria-label="Move down">↓</button>
                <button type="button" onClick={() => duplicate(i)} disabled={cards.length >= max} title="Duplicate" aria-label="Duplicate">⧉</button>
                <button type="button" className="wce-danger" onClick={() => remove(i)} title="Delete" aria-label="Delete">✕</button>
              </div>
            </div>
            <div className="wce-card__body">
              {fields.map((f) => (
                <Field key={f.key} label={f.label} hint={f.hint}>
                  <FieldInput def={f} value={(c[f.key] as string | string[]) ?? emptyValue(f)} onChange={(v) => update(i, f.key, v)} />
                </Field>
              ))}
            </div>
          </div>
        );
      })}
      <div>
        <Button size="sm" variant="outline" onClick={add} disabled={cards.length >= max}>
          + Add {label}
        </Button>
      </div>
    </div>
  );
}

// ---- section --------------------------------------------------------------

function SectionEditor({
  def,
  section,
  open,
  onToggleOpen,
  onChange,
  onReset,
}: {
  def: BlockSectionDef;
  section: BlockSection;
  open: boolean;
  onToggleOpen: () => void;
  onChange: (s: BlockSection) => void;
  onReset: () => void;
}) {
  const setValue = (key: string, v: BlockValue) => onChange({ ...section, values: { ...section.values, [key]: v } });
  return (
    <div className={`wce-section${section.hidden ? " is-hidden" : ""}`}>
      <div className="wce-section__head">
        <button type="button" className="wce-section__toggle" onClick={onToggleOpen} aria-expanded={open}>
          <span className={`wce-chevron${open ? " is-open" : ""}`} aria-hidden="true">›</span>
          <span className="wce-section__copy">
            <span className="wce-section__label">{def.label}</span>
            <span className="wce-section__preview">{sectionPreview(def, section)}</span>
          </span>
          {section.hidden && <Badge tone="warning">Hidden</Badge>}
        </button>
        {!def.fixed && (
          <label className="wce-switch" title="Show or hide this whole section on the website">
            <input type="checkbox" checked={!section.hidden} onChange={(e) => onChange({ ...section, hidden: !e.target.checked })} />
            <span>{section.hidden ? "Hidden" : "Shown"}</span>
          </label>
        )}
      </div>
      {open && (
        <div className="wce-section__body">
          {def.hint && <p className="wce-muted">{def.hint}</p>}
          {def.fields.map((f) =>
            f.type === "cards" ? (
              <div key={f.key} className="wce-group">
                <div className="wce-group__label">
                  {f.label} <span className="wce-muted">({((section.values[f.key] as BlockCard[]) ?? []).length})</span>
                </div>
                {f.hint && <p className="wce-muted">{f.hint}</p>}
                <CardsEditor def={f} cards={(section.values[f.key] as BlockCard[]) ?? []} onChange={(cards) => setValue(f.key, cards)} />
              </div>
            ) : (
              <Field key={f.key} label={f.label} hint={f.hint}>
                <FieldInput def={f} value={(section.values[f.key] as string | string[]) ?? emptyValue(f)} onChange={(v) => setValue(f.key, v)} />
              </Field>
            ),
          )}
          <div className="wce-section__foot">
            <button type="button" className="wce-link" onClick={onReset}>Restore this section&apos;s original content</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---- application form (unchanged behaviour) -------------------------------

type ApplicationFieldType = "text" | "email" | "tel" | "textarea" | "select" | "date";

interface ApplicationFieldDef {
  id: string;
  key: string;
  label: string;
  type: ApplicationFieldType;
  required: boolean;
  options?: string[];
  builtin: boolean;
  enabled: boolean;
}

const FIELD_TYPE_OPTIONS: ApplicationFieldType[] = ["text", "email", "tel", "textarea", "select", "date"];
const ALWAYS_ON_KEYS = new Set(["applicantName", "email", "phone", "section", "levelApplied"]);

function ApplicationFormEditor({ fields, onChange }: { fields: ApplicationFieldDef[]; onChange: (fields: ApplicationFieldDef[]) => void }) {
  const set = (i: number, patch: Partial<ApplicationFieldDef>) => onChange(fields.map((f, idx) => (idx === i ? { ...f, ...patch } : f)));
  const remove = (i: number) => onChange(fields.filter((_, idx) => idx !== i));
  const addCustom = () => onChange([...fields, { id: newId(), key: "", label: "New field", type: "text", required: false, builtin: false, enabled: true }]);

  return (
    <div className="wce-cards">
      {fields.map((f, i) => {
        const locked = ALWAYS_ON_KEYS.has(f.key);
        return (
          <div key={f.id} className="wce-card">
            <div className="wce-card__head">
              <span className="wce-card__num">{i + 1}</span>
              <strong className="wce-card__title">{f.label || "Untitled field"}</strong>
              {f.builtin && <Badge tone="neutral">built-in</Badge>}
              {locked && <Badge tone="info">always on</Badge>}
            </div>
            <div className="wce-card__body">
              <Field label="Label">
                <Input value={f.label} onChange={(e) => set(i, { label: e.target.value })} />
              </Field>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))", gap: 10 }}>
                <Field label="Type">
                  <Select value={f.type} onChange={(e) => set(i, { type: e.target.value as ApplicationFieldType })} disabled={f.builtin}>
                    {FIELD_TYPE_OPTIONS.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </Select>
                </Field>
                <div style={{ display: "flex", alignItems: "center", gap: 16, paddingTop: 22, flexWrap: "wrap" }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13.5 }}>
                    <input type="checkbox" checked={f.required} disabled={locked} onChange={(e) => set(i, { required: e.target.checked })} />
                    Required
                  </label>
                  <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13.5 }}>
                    <input type="checkbox" checked={f.enabled} disabled={locked} onChange={(e) => set(i, { enabled: e.target.checked })} />
                    Shown on the form
                  </label>
                </div>
              </div>
              {f.type === "select" && (
                <Field label="Options (one per line)">
                  <Textarea rows={3} value={(f.options ?? []).join("\n")} onChange={(e) => set(i, { options: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean) })} />
                </Field>
              )}
              {!f.builtin && (
                <div>
                  <Button variant="danger" size="sm" onClick={() => remove(i)}>Remove field</Button>
                </div>
              )}
            </div>
          </div>
        );
      })}
      <div>
        <Button size="sm" variant="outline" onClick={addCustom}>+ Add a custom field</Button>
      </div>
    </div>
  );
}

// ---- page -----------------------------------------------------------------

const APPLICATION_FORM = "__applicationForm";
const RELATED_EDITORS: Record<string, { href: string; label: string }> = {
  contact: { href: "/portal/settings", label: "Edit address and contact details in School Settings" },
  site: { href: "/portal/settings", label: "Edit footer address, phone and email in School Settings" },
  gallery: { href: "/portal/gallery", label: "Manage the photos shown on this page" },
  news: { href: "/portal/news", label: "Manage the news posts shown on this page" },
  pta: { href: "/portal/pta", label: "Manage the executives and meetings shown on this page" },
};

export default function ContentPage() {
  const [content, setContent] = useState<SiteContent | null>(null);
  const [savedJson, setSavedJson] = useState("");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [brand, setBrand] = useState<SiteBrand>("PRIMARY");
  const [pageSlug, setPageSlug] = useState("home");
  const [open, setOpen] = useState<Record<string, boolean>>({});

  const [formFields, setFormFields] = useState<ApplicationFieldDef[] | null>(null);
  const [formSaved, setFormSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    api<SiteContent>("content")
      .then((d) => {
        setContent(d);
        setSavedJson(JSON.stringify(d.site));
      })
      .catch((e) => setLoadError(e.message));
    api<{ fields: ApplicationFieldDef[] }>("applicationForm")
      .then((d) => setFormFields(d.fields))
      .catch(() => setFormFields([]));
  }, []);

  const dirty = !!content && JSON.stringify(content.site) !== savedJson;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const pages = SITE_SCHEMA[brand];
  const pageDef = useMemo(() => pages.find((p) => p.slug === pageSlug), [pages, pageSlug]);

  async function save() {
    if (!content) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const d = await api<SiteContent>("content/save", { method: "POST", body: { site: content.site } });
      setContent(d);
      setSavedJson(JSON.stringify(d.site));
      setNotice("Saved — the website now shows these changes.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function discard() {
    if (!confirm("Discard all unsaved changes?")) return;
    setContent({ site: JSON.parse(savedJson) as SiteBlocks });
    setNotice(null);
  }

  async function saveApplicationForm() {
    if (!formFields) return;
    setFormError(null);
    setFormSaved(false);
    try {
      const d = await api<{ fields: ApplicationFieldDef[] }>("applicationForm/save", { method: "POST", body: { fields: formFields } });
      setFormFields(d.fields);
      setFormSaved(true);
    } catch (e) {
      setFormError((e as Error).message);
    }
  }

  if (loadError) return <Alert tone="danger">{loadError}</Alert>;
  if (!content) return <Spinner size={28} />;

  const setSection = (sectionId: string, s: BlockSection) =>
    setContent((c) => {
      if (!c) return c;
      const site = { ...c.site, [brand]: { ...c.site[brand], [pageSlug]: { ...c.site[brand][pageSlug], [sectionId]: s } } } as SiteBlocks;
      return { site };
    });

  const resetSection = (sectionId: string) => {
    const original = SITE_DEFAULTS[brand][pageSlug]?.[sectionId];
    if (!original || !confirm("Put this section back to its original wording and photos? (You can still discard before saving.)")) return;
    setSection(sectionId, clone(original));
  };

  const resetPage = () => {
    const original = SITE_DEFAULTS[brand][pageSlug];
    if (!original || !pageDef || !confirm(`Put the whole ${pageDef.label} page for ${SITE_BRAND_LABELS[brand]} back to its original content? (You can still discard before saving.)`)) return;
    setContent((c) => (c ? { site: { ...c.site, [brand]: { ...c.site[brand], [pageSlug]: clone(original) } } as SiteBlocks } : c));
  };

  const openKey = (id: string) => `${brand}.${pageSlug}.${id}`;
  const isOpen = (id: string, index: number) => open[openKey(id)] ?? index === 0;
  const setAllOpen = (value: boolean) =>
    setOpen((o) => ({ ...o, ...Object.fromEntries((pageDef?.sections ?? []).map((s) => [openKey(s.id), value])) }));

  const viewUrl = pageDef && pageDef.path && SITE_URL ? `${SITE_URL}${pageDef.path}?school=${BRAND_QUERY[brand]}` : "";

  return (
    <div className="wce">
      <PageHeader
        title="Website content"
        subtitle="Choose a school, then edit one of its live website pages. The page list follows the public website routes; shared site areas and the application form are grouped separately."
      />

      <div className="wce-schools" role="tablist" aria-label="School">
        {SITE_BRANDS.map((b) => (
          <button key={b} type="button" role="tab" aria-selected={brand === b} className={`wce-school${brand === b ? " is-active" : ""}`} onClick={() => setBrand(b)}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={BRAND_LOGOS[b]} alt="" />
            <span>{SITE_BRAND_LABELS[b]}</span>
          </button>
        ))}
      </div>

      <div className="wce-layout">
        <nav className="wce-pages" aria-label="Website pages and shared content">
          <span className="wce-nav-label">Website pages</span>
          {pages.filter((p) => p.path).map((p) => (
            <button key={p.slug} type="button" className={`wce-page${pageSlug === p.slug ? " is-active" : ""}`} onClick={() => setPageSlug(p.slug)}>
              <span>{p.label}</span>
              <small>{p.path}</small>
            </button>
          ))}
          <span className="wce-nav-label">Shared website areas</span>
          {pages.filter((p) => !p.path).map((p) => (
            <button key={p.slug} type="button" className={`wce-page${pageSlug === p.slug ? " is-active" : ""}`} onClick={() => setPageSlug(p.slug)}>
              <span>{p.label}</span>
              <small>Used across pages</small>
            </button>
          ))}
          <span className="wce-nav-label">Website forms</span>
          <button type="button" className={`wce-page${pageSlug === APPLICATION_FORM ? " is-active" : ""}`} onClick={() => setPageSlug(APPLICATION_FORM)}>
            <span>Admission application form</span>
            <small>Shown on /apply</small>
          </button>
        </nav>

        <div className="wce-main">
          {pageSlug === APPLICATION_FORM ? (
            <Card title="Admission application form">
              <p className="wce-muted" style={{ marginTop: 0 }}>
                The questions on the Apply page (used by both schools). Built-in questions can be relabelled, made required or hidden (except the always-on contact and
                class questions); add your own below them.
              </p>
              {formFields === null ? (
                <Spinner size={24} />
              ) : (
                <>
                  <ApplicationFormEditor fields={formFields} onChange={setFormFields} />
                  <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 16, flexWrap: "wrap" }}>
                    <Button onClick={saveApplicationForm}>Save application form</Button>
                    {formSaved && <Alert tone="success">Saved.</Alert>}
                    {formError && <Alert tone="danger">{formError}</Alert>}
                  </div>
                </>
              )}
            </Card>
          ) : pageDef ? (
            <>
              <div className="wce-pagehead">
                <div>
                  <h2>
                    {pageDef.label} <span className="wce-muted">· {SITE_BRAND_LABELS[brand]}</span>
                  </h2>
                  {pageDef.hint && <p className="wce-muted">{pageDef.hint}</p>}
                  {RELATED_EDITORS[pageDef.slug] && (
                    <a className="wce-link" href={RELATED_EDITORS[pageDef.slug]!.href}>
                      {RELATED_EDITORS[pageDef.slug]!.label} ↗
                    </a>
                  )}
                </div>
                <div className="wce-pagehead__tools">
                  {viewUrl && (
                    <a className="duga-btn duga-btn--outline duga-btn--sm" href={viewUrl} target="_blank" rel="noopener noreferrer">
                      View page ↗
                    </a>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => setAllOpen(true)}>Expand all</Button>
                  <Button size="sm" variant="ghost" onClick={() => setAllOpen(false)}>Collapse all</Button>
                  <Button size="sm" variant="ghost" onClick={resetPage}>Restore page</Button>
                </div>
              </div>
              {pageDef.sections.map((s, i) => (
                <SectionEditor
                  key={openKey(s.id)}
                  def={s}
                  section={content.site[brand][pageSlug]?.[s.id] ?? { hidden: false, values: {} }}
                  open={isOpen(s.id, i)}
                  onToggleOpen={() => setOpen((o) => ({ ...o, [openKey(s.id)]: !isOpen(s.id, i) }))}
                  onChange={(v) => setSection(s.id, v)}
                  onReset={() => resetSection(s.id)}
                />
              ))}
            </>
          ) : null}
        </div>
      </div>

      {pageSlug !== APPLICATION_FORM && (
        <div className={`wce-savebar${dirty ? " is-dirty" : ""}`}>
          <span className="wce-savebar__status">
            {error ? <span style={{ color: "var(--duga-danger)" }}>{error}</span> : dirty ? "You have unsaved changes" : notice ?? "All changes saved"}
          </span>
          <div className="wce-savebar__tools">
            {dirty && (
              <Button size="sm" variant="ghost" onClick={discard}>Discard</Button>
            )}
            <Button size="sm" onClick={save} loading={saving} disabled={!dirty || saving}>Save changes</Button>
          </div>
        </div>
      )}
    </div>
  );
}
