import { JSDOM, VirtualConsole } from "jsdom";
import { hasHtmlPractical, type IctAttempt, type PracticalCriterion, type PracticalMark } from "../ict-exam";

function documentFor(html: string) {
  // Neither runScripts nor resources is enabled. Marking parses local text;
  // it never executes student JavaScript or fetches images/styles/iframes.
  return new JSDOM(html, { includeNodeLocations: true, virtualConsole: new VirtualConsole(), url: "https://ict-marking.invalid/" });
}
export function validatePracticalRubric(value: unknown, maximum: number): PracticalCriterion[] {
  if (!Array.isArray(value) || !value.length || value.length > 32) throw new Error("Add 1–32 automatic practical marking criteria.");
  const check = documentFor("");
  try {
    const ids = new Set<string>();
    const rows = value.map((raw, index): PracticalCriterion => {
      if (!raw || typeof raw !== "object") throw new Error(`Practical criterion ${index + 1} is invalid.`);
      const input = raw as Record<string, unknown>;
      const id = String(input.id ?? `criterion-${index + 1}`);
      const label = String(input.label ?? "").trim();
      const kind = String(input.kind);
      const points = Number(input.points); const minCount = Number(input.minCount ?? 1);
      const selector = String(input.selector ?? "").trim(); const expected = String(input.expected ?? "").trim(); const property = String(input.property ?? "").trim().toLowerCase();
      if (!id || ids.has(id) || id.length > 100 || !label || label.length > 180 || !["document", "element", "text", "attribute", "style", "inline-style", "count", "absent"].includes(kind)) throw new Error(`Practical criterion ${index + 1}: add a unique ID, description and valid check type.`);
      ids.add(id);
      if (!Number.isInteger(points) || points < 1 || points > 100 || !Number.isInteger(minCount) || minCount < 1 || minCount > 100) throw new Error(`Practical criterion ${index + 1}: marks and minimum count must be positive whole numbers.`);
      if (expected.length > 500) throw new Error(`Practical criterion ${index + 1}: expected value is too long.`);
      if (kind !== "document") {
        if (!selector || selector.length > 150) throw new Error(`Practical criterion ${index + 1}: enter a selector such as h1 or ul > li.`);
        try { check.window.document.querySelectorAll(selector); } catch { throw new Error(`Practical criterion ${index + 1}: invalid HTML selector.`); }
      }
      if (["attribute", "style", "inline-style"].includes(kind) && (!/^[a-z][a-z0-9-]{0,60}$/.test(property) || (kind !== "attribute" && !expected))) throw new Error(`Practical criterion ${index + 1}: enter an attribute/CSS property and, for CSS, its expected value.`);
      if (kind === "style" || kind === "inline-style") {
        check.window.document.body.style.cssText = "";
        check.window.document.body.style.setProperty(property, expected);
        if (!check.window.document.body.style.getPropertyValue(property)) throw new Error(`Practical criterion ${index + 1}: invalid CSS property or value.`);
      }
      return { id, label, kind: kind as PracticalCriterion["kind"], points, minCount, selector, expected, property };
    });
    if (rows.reduce((sum, row) => sum + row.points, 0) !== maximum) throw new Error(`The practical rubric marks must add up to ${maximum}.`);
    return rows;
  } finally { check.window.close(); }
}

export function markHtmlPractical(html: string, rubric: PracticalCriterion[]): PracticalMark {
  const dom = documentFor(html); const reference = documentFor("");
  const { document } = dom.window;
  const normalize = (text: string) => text.replace(/\s+/g, " ").trim().toLocaleLowerCase();
  const available = (element: Element) => {
    if (element.closest("script,noscript,template,[hidden]")) return false;
    if (element.closest("body")) for (let node: Element | null = element; node; node = node.parentElement) {
      const style = dom.window.getComputedStyle(node);
      if (style.display === "none" || style.visibility === "hidden") return false;
    }
    return true;
  };
  const visibleText = (element: Element): string => [...element.childNodes].map(node => {
    if (node.nodeType === 3) return node.textContent ?? "";
    if (node.nodeType !== 1) return "";
    const child = node as Element;
    return !["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT"].includes(child.tagName) && available(child) ? visibleText(child) : "";
  }).join(" ");
  try {
    const criteria = rubric.map(rule => {
      let passed = false; let detail = "Requirement not found.";
      if (rule.kind === "document") {
        passed = document.doctype?.name === "html" && [document.documentElement, document.head, document.body].every(node => { const location = dom.nodeLocation(node); return !!location && "startTag" in location && "endTag" in location && !!location.startTag && !!location.endTag; });
        detail = passed ? "HTML5 doctype and explicit html, head and body elements found." : "Include <!DOCTYPE html> and explicit html, head and body tags.";
      } else {
        const elements = [...document.querySelectorAll(rule.selector)].filter(element => rule.kind === "absent" || available(element));
        let matching = elements;
        if (rule.kind === "text") matching = elements.filter(element => {
          const text = normalize(visibleText(element));
          return rule.expected ? text.includes(normalize(rule.expected)) : !!text;
        });
        if (rule.kind === "attribute") matching = elements.filter(element => {
          const value = element.getAttribute(rule.property);
          if (value && rule.property === "src" && rule.expected === "/ict-assets/social-club.svg") {
            if (value === rule.expected) return true;
            try {
              const url = new URL(value);
              const host = url.hostname.toLowerCase();
              const approved = host === "localhost" || host === "127.0.0.1" || host.endsWith(".localhost") || host === "primeroseandunicorn.com" || host.endsWith(".primeroseandunicorn.com");
              return approved && ["http:","https:"].includes(url.protocol) && url.pathname === rule.expected && !url.search && !url.hash;
            } catch { return false; }
          }
          return value !== null && (rule.expected ? normalize(value) === normalize(rule.expected) : !!value.trim());
        });
        if (rule.kind === "style" || rule.kind === "inline-style") {
          const probe = reference.window.document.body;
          probe.style.cssText = ""; probe.style.setProperty(rule.property, rule.expected);
          const expected = reference.window.getComputedStyle(probe).getPropertyValue(rule.property).trim().toLowerCase();
          matching = elements.filter(element => {
            if (rule.kind === "inline-style") {
              const inlineValue = (element as HTMLElement).style.getPropertyValue(rule.property);
              if (!inlineValue) return false;
              probe.style.cssText = ""; probe.style.setProperty(rule.property, inlineValue);
              if (reference.window.getComputedStyle(probe).getPropertyValue(rule.property).trim().toLowerCase() !== expected) return false;
            }
            return !!expected && dom.window.getComputedStyle(element).getPropertyValue(rule.property).trim().toLowerCase() === expected;
          });
        }
        passed = rule.kind === "absent" ? matching.length === 0 : rule.kind === "count" ? matching.length === rule.minCount : matching.length >= rule.minCount;
        detail = rule.kind === "absent" ? `Found ${matching.length} prohibited element(s).` : `${matching.length} matching element(s); ${rule.kind === "count" ? "exactly" : "minimum"} ${rule.minCount} required.`;
      }
      return { id: rule.id, label: rule.label, points: rule.points, earned: passed ? rule.points : 0, passed, detail };
    });
    return { version: "html-rubric-v1", score: criteria.reduce((sum, row) => sum + row.earned, 0), maximum: criteria.reduce((sum, row) => sum + row.points, 0), criteria, markedAt: new Date().toISOString() };
  } finally { dom.window.close(); reference.window.close(); }
}

export function automaticallyMarkPractical(attempt: IctAttempt) {
  if (!hasHtmlPractical(attempt.snapshot)) { attempt.practicalScore = 0; return; }
  // Legacy papers without a rubric remain explicitly awaiting examiner marking.
  if (attempt.snapshot.practicalRubric?.length) {
    attempt.autoPractical = markHtmlPractical(attempt.html, attempt.snapshot.practicalRubric);
    attempt.practicalScore = attempt.autoPractical.score;
  }
}
