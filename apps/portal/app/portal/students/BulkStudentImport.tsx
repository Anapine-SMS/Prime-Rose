"use client";

import { useEffect, useMemo, useState } from "react";
import { unzipSync } from "fflate";
import { Alert, Button, Field, Modal, Select } from "@duga/ui";
import { api } from "@/lib/client/api";

type ClassOption = { id: string; name: string; level: { name: string; section: string }; session: { name: string } };
type ImportRow = { line: number; className: string; lastName: string; firstName: string; gender: string; photoFile: string; photoOnly: boolean; parentOnly: boolean; parentName: string; parentPhone: string; parentEmail: string; photoUrl?: string; classGroupId?: string; error?: string };
type ImportResult = { row: number; status: "created" | "skipped" | "photo-updated" | "parent-updated" | "error"; name: string; admissionNumber?: string; tempPassword?: string; message?: string };

function normalize(value: string) {
  return value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function classKey(value: string) {
  const words: Record<string, string> = { one: "1", two: "2", three: "3", four: "4", five: "5", six: "6" };
  return normalize(value)
    .replace(/(class|classroom|stream|arm)$/g, "")
    .replace(/^(prep|preparatory|preprimary|preschool)$/, "preparatory")
    .replace(/primary/g, "grade")
    .replace(/juniorsecondary/g, "jss")
    .replace(/seniorsecondary/g, "sss")
    .replace(/nursery(one|two|three|four|five|six)/g, (_, n: string) => `nursery${words[n]}`)
    .replace(/grade(one|two|three|four|five|six)/g, (_, n: string) => `grade${words[n]}`)
    .replace(/jss(one|two|three)/g, (_, n: string) => `jss${words[n]}`)
    .replace(/js(one|two|three)/g, (_, n: string) => `jss${words[n]}`)
    .replace(/^ss([123])/g, "sss$1")
    .replace(/sss(one|two|three)/g, (_, n: string) => `sss${words[n]}`)
    .replace(/ss(one|two|three)/g, (_, n: string) => `sss${words[n]}`);
}

function parseCsv(source: string): string[][] {
  const text = source.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(cell.trim()); cell = ""; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(cell.trim()); cell = "";
      if (row.some(Boolean)) rows.push(row);
      row = [];
    } else cell += char;
  }
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

const TEMPLATE = "mode,class,lastName,firstName,gender,photoFile,parentName,parentPhone,parentEmail\nENROLL,GRADE ONE,Adegoke,Israel,MALE,photos/Adegoke Israel.jpg,Jane Adegoke,08030000000,parent@example.com\nPHOTO_ONLY,NURSERY ONE,Adebiyi,Samuel,,photos/Adebiyi Samuel.jpg,,,\n";

export function BulkStudentImport({ classes, onComplete }: { classes: ClassOption[]; onComplete: () => void }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [files, setFiles] = useState<Record<string, Uint8Array>>({});
  const [importClasses, setImportClasses] = useState(classes);
  const [loadingImportClasses, setLoadingImportClasses] = useState(false);
  const [classLoadError, setClassLoadError] = useState("");
  const [filename, setFilename] = useState("");
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<ImportResult[]>([]);

  const levelNames = useMemo(() => [...new Set(rows.map((r) => r.className).filter(Boolean))], [rows]);
  const exactGroupOptions = (label: string) => importClasses.filter((c) => classKey(c.level.name) === classKey(label) || classKey(`${c.level.name} ${c.name}`) === classKey(label) || classKey(c.name) === classKey(label));
  const groupOptions = (label: string) => {
    const exact = exactGroupOptions(label);
    if (exact.length) return exact;
    const key = classKey(label);
    const isSecondary = key.startsWith("jss") || key.startsWith("sss");
    const isPrimary = key.startsWith("grade") || key.startsWith("nursery") || key === "preparatory";
    if (isSecondary || isPrimary) {
      const sectionMatches = importClasses.filter((c) => {
        const section = normalize(c.level.section);
        return isSecondary ? section.includes("secondary") : !section.includes("secondary");
      });
      if (sectionMatches.length) return sectionMatches;
    }
    return importClasses;
  };
  const ready = rows.length > 0 && rows.every((r) => r.lastName && r.firstName && r.classGroupId && !r.error);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoadingImportClasses(true);
    setImportClasses([]);
    setClassLoadError("");
    // The roster spans both school sections, so load every class even when
    // the portal header currently scopes the page to Primary or Secondary.
    api<{ items: ClassOption[] }>("classes?section=", { loading: false })
      .then((data) => { if (!cancelled) setImportClasses(data.items); })
      .catch(() => {
        if (!cancelled) {
          setImportClasses(classes);
          setClassLoadError("Could not load classes across both school sections. Refresh the portal and try again.");
        }
      })
      .finally(() => { if (!cancelled) setLoadingImportClasses(false); });
    return () => { cancelled = true; };
  }, [open, classes]);

  useEffect(() => {
    if (!importClasses.length) return;
    setRows((current) => current.map((row) => {
      if (row.classGroupId) return row;
      const options = exactGroupOptions(row.className);
      return options.length === 1 ? { ...row, classGroupId: options[0]!.id } : row;
    }));
  }, [importClasses]);

  function downloadResults() {
    const csv = ["status,name,admissionNumber,tempPassword,message", ...results.map((r) => [r.status, r.name, r.admissionNumber ?? "", r.tempPassword ?? "", r.message ?? ""].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))].join("\n");
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    link.download = "student-import-results.csv";
    link.click();
    URL.revokeObjectURL(link.href);
  }

  async function loadZip(file?: File) {
    setError(""); setRows([]); setFiles({}); setResults([]); setFilename("");
    if (!file) return;
    if (file.size > 100 * 1024 * 1024) { setError("Import ZIP must be under 100 MB."); return; }
    try {
      const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
      const entries = Object.entries(archive).filter(([name]) => !name.endsWith("/"));
      if (entries.length > 500) throw new Error("ZIP contains too many files (maximum 500).");
      const csvEntry = entries.find(([name]) => name.split("/").at(-1)?.toLowerCase() === "students.csv");
      if (!csvEntry) throw new Error("Add a students.csv file to the ZIP.");
      const totalBytes = entries.reduce((sum, [, bytes]) => sum + bytes.length, 0);
      if (totalBytes > 250 * 1024 * 1024) throw new Error("Uncompressed ZIP contents exceed 250 MB.");
      const photos: Record<string, Uint8Array> = {};
      for (const [name, bytes] of entries) {
        if (name === csvEntry[0]) continue;
        const safeName = name.replace(/\\/g, "/").replace(/^\/+/, "");
        if (!/\.(jpe?g|png|webp|gif)$/i.test(safeName)) continue;
        if (bytes.length > 8 * 1024 * 1024) continue;
        photos[safeName] = bytes;
        photos[safeName.split("/").at(-1)!.toLowerCase()] = bytes;
      }
      const csvRows = parseCsv(new TextDecoder().decode(csvEntry[1]));
      if (csvRows.length < 2) throw new Error("students.csv has no student rows.");
      const headers = csvRows[0]!.map((h) => normalize(h));
      const col = (names: string[]) => headers.findIndex((h) => names.includes(h));
      const classCol = col(["class", "grade", "level"]), lastCol = col(["lastname", "surname"]), firstCol = col(["firstname", "firstnames", "givenname"]);
      if ([classCol, lastCol, firstCol].some((i) => i < 0)) throw new Error("CSV needs class, lastName and firstName columns.");
      const genderCol = col(["gender", "sex"]), photoCol = col(["photofile", "photo", "image"]), modeCol = col(["mode", "action"]);
      const parentNameCol = col(["parentname", "guardianname", "parentguardianname"]);
      const parentPhoneCol = col(["parentphone", "guardianphone", "parenttelephone", "guardiantelephone"]);
      const parentEmailCol = col(["parentemail", "guardianemail"]);
      const parsed = csvRows.slice(1).map((cells, i) => {
        const className = cells[classCol] ?? "", lastName = cells[lastCol] ?? "", firstName = cells[firstCol] ?? "";
        const photoFile = photoCol >= 0 ? (cells[photoCol] ?? "") : "";
        const parentName = parentNameCol >= 0 ? (cells[parentNameCol] ?? "") : "";
        const parentPhone = parentPhoneCol >= 0 ? (cells[parentPhoneCol] ?? "") : "";
        const parentEmail = parentEmailCol >= 0 ? (cells[parentEmailCol] ?? "") : "";
        const mode = modeCol >= 0 ? normalize(cells[modeCol] ?? "") : "";
        const photoOnly = mode === "photoonly";
        const parentOnly = mode === "parentonly";
        const genderValue = genderCol >= 0 ? normalize(cells[genderCol] ?? "") : "";
        const gender = ["f", "female", "girl", "girls"].includes(genderValue) ? "FEMALE" : ["m", "male", "boy", "boys"].includes(genderValue) ? "MALE" : "";
        const options = exactGroupOptions(className);
        return { line: i + 2, className, lastName, firstName, gender, photoFile, photoOnly, parentOnly, parentName, parentPhone, parentEmail, classGroupId: options.length === 1 ? options[0]!.id : "", error: !className || !lastName || !firstName ? "Missing class or name" : undefined };
      });
      if (parsed.length > 150) throw new Error("Import at most 150 students per ZIP.");
      setRows(parsed); setFiles(photos); setFilename(file.name);
    } catch (e) { setError(e instanceof Error ? e.message : "Could not read this ZIP."); }
  }

  async function upload() {
    if (!ready || busy) return;
    setBusy(true); setError(""); setProgress("Uploading photos…");
    const payloadByIndex: Array<Record<string, unknown> | null> = Array(rows.length).fill(null);
    const photoFailures = new Map<number, string>();
    try {
      let next = 0, done = 0;
      const worker = async () => {
        while (true) {
          const i = next++;
          if (i >= rows.length) return;
          const row = rows[i]!;
          let photoUrl: string | undefined;
          if (row.photoFile) {
            const image = files[row.photoFile.replace(/\\/g, "/").replace(/^\/+/, "")] ?? files[row.photoFile.split("/").at(-1)!.toLowerCase()];
            if (!image) photoFailures.set(row.line, `Photo not found: ${row.photoFile}`);
            else {
              const mime = /\.png$/i.test(row.photoFile) ? "image/png" : /\.webp$/i.test(row.photoFile) ? "image/webp" : /\.gif$/i.test(row.photoFile) ? "image/gif" : "image/jpeg";
              const form = new FormData();
              form.append("file", new File([new Uint8Array(image)], row.photoFile.split("/").at(-1) || "student.jpg", { type: mime }));
              try {
                const response = await fetch("/api/upload?purpose=student-photo", { method: "POST", body: form });
                const json = await response.json();
                if (!response.ok || !json.ok) photoFailures.set(row.line, json.error || "Photo upload failed");
                else photoUrl = json.data.url as string;
              } catch { photoFailures.set(row.line, "Photo upload failed"); }
            }
          }
          if (!photoFailures.has(row.line)) payloadByIndex[i] = {
            firstName: row.firstName,
            lastName: row.lastName,
            gender: row.gender || undefined,
            classGroupId: row.classGroupId,
            photoOnly: row.photoOnly,
            parentOnly: row.parentOnly,
            photoUrl,
            parentName: row.parentName || undefined,
            parentPhone: row.parentPhone || undefined,
            parentEmail: row.parentEmail || undefined,
          };
          done++;
          setProgress(`Uploading photos ${done}/${rows.length}…`);
        }
      };
      await Promise.all(Array.from({ length: Math.min(5, rows.length) }, worker));
      const payload = payloadByIndex.filter((row): row is Record<string, unknown> => row !== null);
      setProgress("Enrolling students…");
      const result = await api<{ results: ImportResult[] }>("students/bulkImport", { method: "POST", body: { students: payload } });
      const merged = [...result.results, ...[...photoFailures.entries()].map(([line, message]) => ({ row: line - 1, status: "error" as const, name: `${rows[line - 2]?.lastName ?? ""}, ${rows[line - 2]?.firstName ?? ""}`, message }))].sort((a, b) => a.row - b.row);
      setResults(merged); setProgress(""); onComplete();
    } catch (e) { setError(e instanceof Error ? e.message : "Bulk import failed."); setProgress(""); }
    finally { setBusy(false); }
  }

  return <>
    <Button variant="outline" onClick={() => setOpen(true)}>Bulk upload students</Button>
    <Modal open={open} onClose={() => { if (!busy) setOpen(false); }} title="Bulk upload students" wide>
      <div style={{ display: "grid", gap: 14 }}>
        <Alert tone="info">Use students.csv with optional parentName, parentPhone and parentEmail columns. Set mode to PARENT_ONLY to link contacts to existing students without creating new student records.</Alert>
        <a href={`data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE)}`} download="students-template.csv">Download CSV template</a>
        <Field label="Roster ZIP" required><input type="file" accept=".zip,application/zip" onChange={(e) => void loadZip(e.target.files?.[0])} /></Field>
        {filename && <div>{filename}: {rows.length} rows, {Object.keys(files).filter((name) => name.includes("/")).length} photo files</div>}
        {levelNames.map((name) => {
          const options = groupOptions(name);
          return <Field key={name} label={`Class for ${name}`} required><Select value={rows.find((r) => r.className === name)?.classGroupId ?? ""} onChange={(e) => setRows((all) => all.map((r) => r.className === name ? { ...r, classGroupId: e.target.value } : r))}>
            <option value="">Choose class</option>
            {options.map((c) => <option key={c.id} value={c.id}>{c.level.name} {c.name} · {c.session.name}</option>)}
          </Select>{exactGroupOptions(name).length === 0 && <small>No exact name match; choose the correct existing class from the list.</small>}</Field>;
        })}
        {loadingImportClasses && <Alert tone="info">Loading classes from both school sections…</Alert>}
        {classLoadError && <Alert tone="warning">{classLoadError}</Alert>}
        {error && <Alert tone="danger">{error}</Alert>}
        {progress && <Alert tone="info">{progress}</Alert>}
        {results.length > 0 && <>
          <Alert tone={results.some((r) => r.status === "error") ? "warning" : "success"}>{results.filter((r) => r.status === "created").length} enrolled · {results.filter((r) => r.status === "photo-updated").length} photos updated · {results.filter((r) => r.status === "parent-updated").length} parent contacts linked · {results.filter((r) => r.status === "skipped").length} skipped · {results.filter((r) => r.status === "error").length} errors.</Alert>
          <Button variant="outline" onClick={downloadResults}>Download login details and results</Button>
        </>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <Button variant="ghost" onClick={() => setOpen(false)} disabled={busy}>Close</Button>
          <Button onClick={() => void upload()} disabled={!ready || busy || loadingImportClasses} loading={busy}>Upload roster</Button>
        </div>
      </div>
    </Modal>
  </>;
}
