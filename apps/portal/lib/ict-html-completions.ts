import { getLanguageService } from "vscode-html-languageservice";
import { TextDocument } from "vscode-languageserver-textdocument";

const languageService = getLanguageService();
const voidTags = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
export type HtmlSuggestion = { label: string; insertText: string; start: number; end: number; snippet: boolean; filterText?: string; detail?: string; documentation?: string };

/** Use VS Code's HTML suggestions, expanding opening tags into paired snippets. */
export function htmlSuggestions(html: string, offset: number): HtmlSuggestion[] {
  const document = TextDocument.create("inmemory://ict/index.html", "html", 1, html);
  const position = document.positionAt(offset);
  const parsed = languageService.parseHTMLDocument(document);
  const completions = languageService.doComplete(document, position, parsed);
  const opening = html.slice(0, offset).match(/<([a-z][\w:-]*)?$/i);
  return completions.items.map(entry => {
    const edit = entry.textEdit;
    const range = edit && ("range" in edit ? edit.range : edit.replace);
    const result: HtmlSuggestion = {
      label: entry.label, insertText: edit?.newText ?? entry.insertText ?? entry.label,
      start: range ? document.offsetAt(range.start) : offset,
      end: range ? document.offsetAt(range.end) : offset,
      snippet: entry.insertTextFormat === 2, filterText: entry.filterText,
      detail: entry.detail,
      documentation: typeof entry.documentation === "string" ? entry.documentation : entry.documentation?.value,
    };
    if (opening && /^[a-z][\w:-]*$/i.test(entry.label)) {
      const suffix = html.slice(offset).match(/^[\w:-]*/)?.[0] ?? "";
      const afterName = html.slice(offset + suffix.length);
      // Preserve existing attributes; the language service already replaces
      // just the tag name in this less common editing context.
      if (/^\s+[\w:-]+\s*=/.test(afterName)) return result;
      const tag = entry.label;
      result.start = offset - opening[0].length;
      result.end = offset + suffix.length + Number(afterName.startsWith(">"));
      const existingClose = new RegExp(`^\\s*</${tag}\\s*>`, "i").test(html.slice(result.end));
      result.insertText = voidTags.has(tag.toLowerCase()) ? `<${tag}$0>` : `<${tag}>$0${existingClose ? "" : `</${tag}>`}`;
      result.snippet = true;
      result.filterText = `<${tag}`;
      result.detail = voidTags.has(tag.toLowerCase()) ? "HTML void element" : `Insert <${tag}> and </${tag}>`;
    }
    return result;
  });
}
