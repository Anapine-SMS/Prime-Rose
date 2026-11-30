"use client";
import { useRef } from "react";
import Editor, { loader, type OnMount, type BeforeMount } from "@monaco-editor/react";
import type { IDisposable, IPosition, editor as MonacoEditor } from "monaco-editor";
import { HTML_BLUEPRINT } from "@/lib/ict-exam";
import { htmlSuggestions } from "@/lib/ict-html-completions";

loader.config({ paths: { vs: "/editor/vs" } });
export default function HtmlEditor({ value, onChange, readOnly = false, onReady }: { value: string; onChange?: (value: string) => void; readOnly?: boolean; onReady?: () => void }) {
  const provider = useRef<IDisposable | null>(null);
  const beforeMount: BeforeMount = monaco => {
    monaco.languages.html.htmlDefaults.setOptions({ format: { tabSize: 2, insertSpaces: true }, suggest: { html5: true } });
    // Keep native formatting/hover providers. A single completion provider
    // avoids duplicate suggestions where one inserts only an opening tag.
    monaco.languages.html.htmlDefaults.setModeConfiguration({ ...monaco.languages.html.htmlDefaults.modeConfiguration, completionItems: false });
    provider.current = monaco.languages.registerCompletionItemProvider("html", {
      triggerCharacters: ["!", "<", "/", " ", "=", '"', "'", ":", "."],
      provideCompletionItems(model: MonacoEditor.ITextModel, position: IPosition) {
        const before = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
        if (before.endsWith("!") || before.endsWith("html:5")) {
          const length = before.endsWith("!") ? 1 : 6;
          return { suggestions: [{ label: "! — HTML5 document", filterText: "! html:5", kind: monaco.languages.CompletionItemKind.Snippet, documentation: "Create a complete HTML5 document.", insertText: HTML_BLUEPRINT, insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet, range: new monaco.Range(position.lineNumber, position.column - length, position.lineNumber, position.column), sortText: "0" }] };
        }
        return { suggestions: htmlSuggestions(model.getValue(), model.getOffsetAt(position)).map(item => {
          const start = model.getPositionAt(item.start); const end = model.getPositionAt(item.end);
          return { label: item.label, kind: item.snippet ? monaco.languages.CompletionItemKind.Snippet : monaco.languages.CompletionItemKind.Property, insertText: item.insertText, insertTextRules: item.snippet ? monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet : monaco.languages.CompletionItemInsertTextRule.None, range: new monaco.Range(start.lineNumber, start.column, end.lineNumber, end.column), filterText: item.filterText, detail: item.detail, documentation: item.documentation };
        }) };
      },
    });
  };
  const onMount: OnMount = (editor, monaco) => {
    onReady?.();
    editor.onDidDispose(() => { provider.current?.dispose(); provider.current = null; });
    editor.addCommand(monaco.KeyCode.Tab, () => {
      const model = editor.getModel(); const position = editor.getPosition();
      if (!model || !position || readOnly) return;
      const before = model.getLineContent(position.lineNumber).slice(0, position.column - 1);
      if (/^\s*(?:!|html:5)$/.test(before)) {
        const length = before.endsWith("!") ? 1 : 6;
        editor.executeEdits("html-blueprint", [{ range: new monaco.Range(position.lineNumber, position.column - length, position.lineNumber, position.column), text: HTML_BLUEPRINT.replace("$0", ""), forceMoveMarkers: true }]);
        editor.setPosition({ lineNumber: position.lineNumber + 8, column: 3 });
      } else editor.trigger("keyboard", "tab", null);
    }, "!suggestWidgetVisible && editorTextFocus && !editorReadonly");
  };
  return <Editor height="100%" language="html" theme="vs-dark" value={value} onChange={value => onChange?.(value ?? "")} beforeMount={beforeMount} onMount={onMount} loading={<p style={{ padding: 24, color: "#c4d5df" }}>Opening HTML editor…</p>} options={{ readOnly, automaticLayout: true, fontSize: 15, fontFamily: "Consolas, 'Courier New', monospace", tabSize: 2, insertSpaces: true, minimap: { enabled: false }, scrollBeyondLastLine: false, wordWrap: "on", formatOnPaste: true, formatOnType: true, autoClosingBrackets: "always", autoClosingQuotes: "always", quickSuggestions: true, suggestOnTriggerCharacters: true, snippetSuggestions: "top", padding: { top: 18 }, accessibilitySupport: "auto", contextmenu: true, fixedOverflowWidgets: true }} />;
}
