// Splits a scheme-of-work PDF's extracted text into per (subject, level,
// term) chunks. These documents consistently repeat a "<LEVEL> <SUBJECT>
// SCHEME OF WORK" (or "<SUBJECT> SCHEME OF WORK (<LEVEL>)") header line once
// per term — see apps/portal/lib/server/modules/scheme.ts for how this is
// used. Deliberately NOT a full table parser: it only finds where each
// term's section starts, tags it with a best-effort level/subject/term, and
// keeps the raw text — the AI reads that directly to find a specific week or
// topic, which is far more robust to the source document's exact layout
// than trying to parse the week/topic/subtopic table structure ourselves.

const LEVEL_PATTERN =
  /\b(PRE-?NURSERY|PREPARATORY|PREP|NURSERY\s?(?:[123]|ONE|TWO|THREE)|PRIMARY\s?(?:[1-6]|ONE|TWO|THREE|FOUR|FIVE|SIX)|GRADE\s?(?:[1-6]|ONE|TWO|THREE|FOUR|FIVE|SIX)|JSS\s?[123]|JS\s?[123]|SSS\s?[123]|SS\s?[123])\b/i;

const TERM_PATTERN = /\b(?:(FIRST|SECOND|THIRD)\s+TERM|TERM\s+(1|2|3|ONE|TWO|THREE)|([123])(?:ST|ND|RD)\s+TERM)\b/i;
const NUMBER_WORDS: Record<string, string> = { ONE: "1", TWO: "2", THREE: "3", FOUR: "4", FIVE: "5", SIX: "6" };

function normalizeLevelLabel(value: string): string {
  const compact = value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (["PREP", "PREPARATORY", "PRENURSERY"].includes(compact)) return "PREPARATORY";
  const match = compact.match(/^(GRADE|PRIMARY|NURSERY|JSS|JS|SSS|SS)([A-Z0-9]+)$/);
  if (!match) return compact;
  const prefix = match[1] === "GRADE" ? "PRIMARY" : match[1] === "JS" ? "JSS" : match[1] === "SS" ? "SSS" : match[1]!;
  const suffix = NUMBER_WORDS[match[2]!] ?? match[2]!;
  return `${prefix}${suffix}`;
}

function termFromText(text: string): string | null {
  const match = text.match(TERM_PATTERN);
  if (!match) return null;
  if (match[1]) return match[1].toUpperCase();
  const number = match[2] ?? match[3];
  return ({ "1": "FIRST", ONE: "FIRST", "2": "SECOND", TWO: "SECOND", "3": "THIRD", THREE: "THIRD" })[number!.toUpperCase()] ?? null;
}

// A real section header ("MATHEMATICS SCHEME OF WORK (PRIMARY 4)") vs a
// table-of-contents line ("MATHEMATICS SCHEME OF WORK ....... 780") — TOC
// entries always have a dot-leader (or a long run of them) before the page
// number, which a real header line never does.
function isTocLine(line: string): boolean {
  return /\.{3,}/.test(line) || /…{2,}/.test(line);
}

function normalizeLine(line: string): string {
  return line.replace(/[ \t]+/g, " ").trim();
}

function normalizeHeaderLine(line: string): string {
  // NAPPS PDFs mix "JSS 1" with dotted forms such as "J.S.S 1".
  return normalizeLine(line).replace(/(?<=[A-Za-z])\.(?=[A-Za-z])/g, "");
}

function isMetadataLine(line: string): boolean {
  const normalized = normalizeHeaderLine(line).toUpperCase();
  return !normalized || /^PAGE\s*\|?\s*\d+$/.test(normalized) ||
    /^(NATIONAL ASSOCIATION|NATIONAL UNIFIED|NAPPS|TEACHING SCHEMES|SCHEME OF WORK|FOR)\b/.test(normalized);
}

function subjectHeadingBefore(lines: string[], index: number, knownSubjects: string[]): { subject: string; index: number } | null {
  for (let i = index - 1; i >= Math.max(0, index - 7); i--) {
    const candidate = normalizeHeaderLine(lines[i] ?? "");
    if (isMetadataLine(candidate) || LEVEL_PATTERN.test(candidate) || TERM_PATTERN.test(candidate) || isTocLine(candidate)) continue;
    const known = knownSubjects.find((subject) => candidate.toUpperCase().replace(/[^A-Z0-9]/g, "").includes(subject.toUpperCase().replace(/[^A-Z0-9]/g, "")));
    if (candidate.length > 100 || /^\d/.test(candidate) || (!known && /^(WEEK|REVISION|EXAMINATION|CONTINUOUS ASSESSMENT)\b/i.test(candidate))) continue;
    return { subject: known ?? subjectFromHeader(candidate), index: i };
  }
  return null;
}

function levelFromHeader(header: string): string | null {
  const m = header.match(LEVEL_PATTERN);
  if (!m) return null;
  const raw = m[1]!.toUpperCase().replace(/[ \t]+/g, " ").trim();
  const normalized = normalizeLevelLabel(raw);
  const display = normalized.match(/^(PREPARATORY|NURSERY|PRIMARY|JSS|SSS)(\d)$/);
  return display ? `${display[1]} ${display[2]}` : raw;
}

function subjectFromHeader(header: string): string {
  let s = header;
  // Drop a parenthetical only when it's the level (e.g. "(PRIMARY 4)"), not
  // a real part of the subject name (e.g. "(CRS)").
  s = s.replace(/\(([^)]*)\)/g, (whole, inner) => (LEVEL_PATTERN.test(inner) ? " " : whole));
  s = s.replace(LEVEL_PATTERN, " ");
  s = s.replace(TERM_PATTERN, " ");
  s = s.replace(/SCHEME\s*OF\s*WORK/i, " ");
  // The JSS NAPPS document prefixes several subject groups with a short
  // curriculum-area label, e.g. "(BST) – BASIC SCIENCE". The subject itself
  // is the useful label for the school curriculum picker.
  s = s.replace(/^\s*\((?:BST|NVE|RS|PVS|NL|FL)\)\s*[–—-]\s*/i, " ");
  s = s.replace(/^\s*FOR\s+/i, " ");
  s = s.replace(/[ \t]+/g, " ").replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").trim();
  // Title-case for display; the raw header (inside `text`) keeps the original.
  return s
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/\bCrs\b/, "CRS")
    .replace(/\bIrs\b/, "IRS");
}

function inferSubjectFromContent(text: string): string | null {
  const clues: Array<[string, RegExp]> = [
    ["English Studies", /\b(?:READING FROM PASSAGES|GRAMMATICAL ACCURACY|LISTENING AND SPEAKING|COMPREHENSION\s*[-/]\s*SUMMARY|CONTINUOUS WRITING)\b/i],
    ["Mathematics", /\b(?:WHOLE NUMBER|STANDARD FORM OF NUMBERS|DIRECTED NUMBERS|BINARY NUMBERS|QUANTITATIVE REASONING|QUADRATIC EQUATIONS|FRACTIONS AND DECIMALS)\b/i],
    ["Business Studies", /\b(?:INTRODUCTION TO BUSINESS STUDIES|FACTORS OF PRODUCTION|AIDS TO TRADE|OFFICE PROCEDURE|DOUBLE ENTRY BOOKKEEPING|JOURNALS)\b/i],
    ["Computer Studies", /\b(?:COMPUTER PROGRAMMING LANGUAGE|BASIC LANGUAGE|COMPUTER STUDIES)\b/i],
    ["Christian Religious Studies", /\b(?:CALL OF THE DISCIPLES|THE HOLY BIBLE|JESUS CHRIST|DISCIPLESHIP)\b/i],
    ["Hausa Language", /\b(?:ZANGO NA (?:DAYA|BIYU|UKU)|HARSHE:|AL[’']ADA:)\b/i],
    ["Cultural And Creative Arts", /\b(?:ELEMENTS OF DESIGN|NIGERIA TRADITIONAL ART|CULTURAL AND CREATIVE ARTS)\b/i],
    ["History", /\b(?:GHANA EMPIRE|TRANS[- ]?SAHARAN TRADE|HISTORY OF NIGERIA)\b/i],
    ["Physical And Health Education", /\b(?:RECREATION, LEISURE AND DANCE|PHYSICAL FITNESS|PHYSICAL AND HEALTH EDUCATION)\b/i],
  ];
  return clues.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

export interface SchemeChunk {
  levelName: string | null;
  subjectName: string;
  term: string | null;
  text: string;
  pageStart: number;
  pageEnd: number;
}

export function parseSchemeText(pagedText: string, knownSubjects: string[] = []): SchemeChunk[] {
  // pagedText is a concatenation of "\n\n===== PAGE N =====\n<page text>"
  // blocks (see scheme.ts ingest). Split into individual pages first so each
  // chunk can carry an accurate page range.
  const pageBlocks = pagedText
    .split(/={5}\s*PAGE\s+(\d+)\s*={5}/)
    .slice(1); // first element before the first marker is empty/front-matter
  const pages: Array<{ num: number; text: string }> = [];
  for (let i = 0; i < pageBlocks.length; i += 2) {
    pages.push({ num: Number(pageBlocks[i]), text: pageBlocks[i + 1] ?? "" });
  }

  type HeaderHit = { pageIndex: number; charIndex: number; levelName: string | null; subjectName: string; term: string | null };
  const hits: HeaderHit[] = [];
  for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
    const lines = pages[pageIndex]!.text.split("\n");
    const offsets: number[] = [];
    let offset = 0;
    for (const rawLine of lines) {
      offsets.push(offset);
      offset += rawLine.length + 1;
    }
    for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
      const line = normalizeHeaderLine(lines[lineIndex] ?? "");
      const nextLine = normalizeHeaderLine(lines[lineIndex + 1] ?? "");
      const nextTwoLines = [nextLine, normalizeHeaderLine(lines[lineIndex + 2] ?? "")].filter(Boolean).join(" ");
      const currentLevel = levelFromHeader(line);
      const currentTerm = termFromText(line);
      if (!line || isTocLine(line)) continue;
      if (!currentLevel && !currentTerm && isMetadataLine(line)) continue;
      // Don't interpret a numbered revision/exam row as the subject header
      // just because the next line contains the class and term.
      if (!currentLevel && !currentTerm && /^\s*\d+\s+(?:REVISION|EXAMINATION|JARABAWA)\b/i.test(line)) continue;
      let levelName = currentLevel;
      let term = currentTerm;
      let headingLine = lineIndex;
      let subjectName = "";
      let startLine = lineIndex;

      // NAPPS documents commonly put the subject on one line and its class /
      // term on the next (for example "ENGLISH STUDIES" then "SSS 1 - FIRST
      // TERM"). Keep that subject line as the section heading.
      const nextLevel = levelFromHeader(nextLine);
      const nextTerm = termFromText(nextLine);
      if (!currentLevel && !currentTerm && nextLevel && nextTerm && !isMetadataLine(line) && line.length < 100) {
        levelName = nextLevel;
        term = nextTerm;
        subjectName = subjectHeadingBefore(lines, lineIndex + 1, knownSubjects)?.subject ?? subjectFromHeader(line);
        startLine = lineIndex;
        headingLine = lineIndex + 1;
      } else {
        // Other sections split the class and term across adjacent lines.
        const combinedLevel = levelName ?? levelFromHeader(`${line} ${nextTwoLines}`);
        const combinedTerm = term ?? termFromText(`${line} ${nextTwoLines}`);
        levelName = combinedLevel;
        term = combinedTerm;
        const hasSchemeHeader = /SCHEME\s*OF\s*WORK/i.test(line) && !!levelName;
        const hasHeader = !!levelName && (!!term || hasSchemeHeader);
        const headerLength = (currentLevel && currentTerm) || hasSchemeHeader
          ? line.length
          : `${line} ${nextTwoLines}`.length;
        if (!hasHeader || headerLength >= 180) continue;

        const inlineSubject = subjectFromHeader(line);
        if (hasSchemeHeader && !inlineSubject) {
          const nearText = lines.slice(lineIndex + 1, lineIndex + 14).join(" ");
          subjectName = /[\u0600-\u06FF]/.test(nearText) ? "Arabic Language" : "General Studies";
        } else if (inlineSubject && !/^(for|scheme of work)$/i.test(inlineSubject)) {
          const normalizedInline = inlineSubject.toUpperCase().replace(/[^A-Z0-9]/g, "");
          subjectName = knownSubjects.find((subject) => normalizedInline === subject.toUpperCase().replace(/[^A-Z0-9]/g, "")) ?? inlineSubject;
        } else {
          const subjectHeading = subjectHeadingBefore(lines, lineIndex, knownSubjects);
          subjectName = subjectHeading?.subject ?? "";
          startLine = subjectHeading?.index ?? lineIndex;
        }
      }

      if (!subjectName || /^(for|scheme of work)$/i.test(subjectName)) {
        const nearText = [
          lines.slice(headingLine + 1, headingLine + 18).join(" "),
          pages[pageIndex + 1]?.text.slice(0, 1200) ?? "",
        ].join(" ");
        subjectName = /[\u0600-\u06FF]/.test(nearText)
          ? "Arabic Language"
          : inferSubjectFromContent(nearText) ?? "General Studies";
      }
      // A title page such as "SCHEME OF WORK FOR S.S.S 3" is only a cover;
      // the actual subject sections start on the following page.
      if (/SCHEME\s*OF\s*WORK\s+FOR\b/i.test(line) && !subjectFromHeader(line)) continue;
      hits.push({
        pageIndex,
        charIndex: offsets[startLine] ?? offsets[headingLine] ?? 0,
        levelName,
        subjectName,
        term,
      });
      // The same header can span two adjacent lines; skip lines already
      // consumed by this match.
      if (headingLine > lineIndex) lineIndex = headingLine;
    }
  }
  if (hits.length === 0) return [];

  const chunks: SchemeChunk[] = [];
  for (let i = 0; i < hits.length; i++) {
    const hit = hits[i]!;
    const next = hits[i + 1];
    const endPageIndex = next ? next.pageIndex : pages.length - 1;
    const endCharIndex = next ? next.charIndex : pages[endPageIndex]!.text.length;

    let text = "";
    if (hit.pageIndex === endPageIndex) {
      text = pages[hit.pageIndex]!.text.slice(hit.charIndex, endCharIndex);
    } else {
      text = pages[hit.pageIndex]!.text.slice(hit.charIndex);
      for (let p = hit.pageIndex + 1; p < endPageIndex; p++) text += "\n" + pages[p]!.text;
      text += "\n" + pages[endPageIndex]!.text.slice(0, endCharIndex);
    }
    text = text.trim();
    // A real subject section runs for a page or more of week-by-week detail;
    // a stray "SCHEME OF WORK" mention in a sentence elsewhere won't.
    if (text.length < 200) continue;

    chunks.push({
      levelName: hit.levelName,
      subjectName: hit.subjectName,
      term: hit.term ?? termFromText(text),
      text,
      pageStart: pages[hit.pageIndex]!.num,
      pageEnd: pages[endPageIndex]!.num,
    });
  }
  return chunks;
}
