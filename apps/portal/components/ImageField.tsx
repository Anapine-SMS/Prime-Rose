"use client";

import { useState } from "react";
import { Input } from "@duga/ui";

// A URL text field with an "Upload" button next to it — lets an editor
// either paste an already-hosted image URL or pick a file straight from
// their device (uploaded via /api/upload, same endpoint the Gallery page
// uses). Shared by every admin editor that has an image field (Website
// Content, News & Events, …) instead of each page re-implementing its own
// upload wiring.
export function ImageField({ value, onChange, hint, uploadPurpose }: { value: string; onChange: (v: string) => void; hint?: string; uploadPurpose?: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setErr(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const url = uploadPurpose ? `/api/upload?purpose=${uploadPurpose}` : "/api/upload";
      const res = await fetch(url, { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || "Upload failed");
      onChange(json.data.url);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder="Paste image URL or upload from device" />
        <label className="duga-btn duga-btn--outline duga-btn--sm" style={{ flexShrink: 0, cursor: "pointer", margin: 0 }}>
          <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" style={{ display: "none" }} onChange={(e) => pick(e.target.files?.[0])} />
          {busy ? "Uploading…" : "Upload"}
        </label>
      </div>
      {err && <span style={{ color: "var(--duga-danger)", fontSize: 12 }}>{err}</span>}
      {value && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={value} alt="" style={{ height: 56, borderRadius: 8, marginTop: 8, border: "1px solid var(--duga-border)" }} />
      )}
      {hint && <span className="duga-field__hint">{hint}</span>}
    </div>
  );
}
