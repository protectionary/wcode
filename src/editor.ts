import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  type CompletionContext,
  completionKeymap,
  snippetCompletion,
} from "@codemirror/autocomplete";
import {
  copyLineDown,
  copyLineUp,
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  moveLineDown,
  moveLineUp,
  toggleComment,
} from "@codemirror/commands";
import { cpp } from "@codemirror/lang-cpp";
import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { markdown } from "@codemirror/lang-markdown";
import { python } from "@codemirror/lang-python";
import { rust } from "@codemirror/lang-rust";
import { xml } from "@codemirror/lang-xml";
import { yaml } from "@codemirror/lang-yaml";
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  HighlightStyle,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from "@codemirror/language";
import { gotoLine, highlightSelectionMatches, searchKeymap, selectNextOccurrence } from "@codemirror/search";
import { Compartment, EditorState, type Extension, RangeSetBuilder, StateEffect, StateField } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  gutter,
  GutterMarker,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  rectangularSelection,
  scrollPastEnd,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from "@codemirror/view";
import { tags } from "@lezer/highlight";
import type { DiagnosticItem } from "./types";

export interface SymbolEntry {
  name: string;
  kind: string;
  line: number;
}

const editorHighlight = HighlightStyle.define([
  { tag: [tags.keyword, tags.controlKeyword, tags.definitionKeyword, tags.moduleKeyword, tags.operatorKeyword, tags.modifier], color: "var(--syn-keyword)", fontWeight: "500" },
  { tag: [tags.self, tags.bool, tags.null, tags.atom], color: "var(--syn-keyword)", fontWeight: "500" },
  { tag: [tags.typeName, tags.className, tags.namespace, tags.typeOperator], color: "var(--syn-type)" },
  { tag: [tags.standard(tags.typeName), tags.standard(tags.variableName)], color: "var(--syn-builtin)" },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.function(tags.definition(tags.variableName)), tags.function(tags.definition(tags.propertyName))], color: "var(--syn-func)" },
  { tag: [tags.name, tags.variableName], color: "var(--syn-ident)" },
  { tag: [tags.propertyName, tags.definition(tags.propertyName)], color: "var(--syn-property)" },
  { tag: [tags.constant(tags.variableName), tags.special(tags.variableName)], color: "var(--syn-constant)" },
  { tag: [tags.labelName], color: "var(--syn-macro)" },
  { tag: [tags.macroName, tags.annotation, tags.processingInstruction, tags.meta], color: "var(--syn-macro)" },
  { tag: [tags.string, tags.character, tags.docString], color: "var(--syn-string)" },
  { tag: [tags.special(tags.string), tags.escape], color: "var(--syn-macro)", fontWeight: "500" },
  { tag: [tags.regexp], color: "var(--syn-regexp)" },
  { tag: [tags.url, tags.link], color: "var(--syn-type)", textDecoration: "underline", textUnderlineOffset: "2px" },
  { tag: [tags.number, tags.integer, tags.float, tags.unit], color: "var(--syn-number)" },
  { tag: [tags.color], color: "var(--syn-constant)" },
  { tag: [tags.tagName], color: "var(--syn-tag)" },
  { tag: [tags.attributeName], color: "var(--syn-attr)" },
  { tag: [tags.attributeValue], color: "var(--syn-string)" },
  { tag: [tags.angleBracket], color: "var(--syn-operator)" },
  { tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment], color: "var(--syn-comment)", fontStyle: "italic" },
  { tag: [tags.operator, tags.compareOperator, tags.logicOperator, tags.arithmeticOperator, tags.definitionOperator, tags.derefOperator, tags.punctuation, tags.separator, tags.bracket, tags.brace, tags.squareBracket, tags.paren], color: "var(--syn-operator)" },
  { tag: [tags.heading], color: "var(--syn-keyword)", fontWeight: "600" },
  { tag: [tags.strong], fontWeight: "700", color: "var(--fg-primary)" },
  { tag: [tags.emphasis], fontStyle: "italic" },
  { tag: [tags.strikethrough], textDecoration: "line-through", color: "var(--fg-dim)" },
  { tag: [tags.monospace], color: "var(--syn-func)" },
  { tag: [tags.quote], color: "var(--syn-comment)", fontStyle: "italic" },
  { tag: [tags.invalid], color: "var(--syn-invalid)", textDecoration: "underline wavy var(--syn-invalid)" },
]);

const baseTheme = EditorView.theme({
  "&": {
    color: "var(--fg-primary)",
    backgroundColor: "transparent",
    height: "100%",
    flex: "1",
    minHeight: "0",
  },
  ".cm-content": {
    caretColor: "var(--fg-primary)",
  },
  ".cm-scroller": {
    fontFamily: "var(--editor-font-family)",
    fontSize: "var(--editor-font-size)",
    lineHeight: "var(--editor-line-height)",
    fontVariantLigatures: "var(--editor-ligatures)",
  },
  ".cm-gutters": {
    backgroundColor: "transparent",
    color: "var(--fg-dim)",
    border: "none",
  },
  ".cm-activeLine": {
    backgroundColor: "var(--cm-active-line)",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "transparent",
    color: "var(--fg-primary)",
  },
  ".cm-matchingBracket": {
    backgroundColor: "var(--cm-matching-bg)",
    outline: "1px solid var(--cm-matching-border)",
  },
});

const quietErrMark = Decoration.mark({ class: "cm-quiet-err" });
const quietWarnMark = Decoration.mark({ class: "cm-quiet-warn" });
const loudErrMark = Decoration.mark({ class: "cm-loud-err" });
const loudWarnMark = Decoration.mark({ class: "cm-loud-warn" });

function scanDiagnostics(
  text: string,
  filePath: string,
): { ranges: { from: number; to: number; severity: "error" | "warning" }[]; items: DiagnosticItem[] } {
  const ranges: { from: number; to: number; severity: "error" | "warning" }[] = [];
  const items: DiagnosticItem[] = [];
  const lines = text.split("\n");

  const posToLineCol = (offset: number): { line: number; col: number } => {
    let acc = 0;
    for (let i = 0; i < lines.length; i++) {
      const next = acc + lines[i].length + 1;
      if (offset < next) return { line: i + 1, col: offset - acc + 1 };
      acc = next;
    }
    return { line: lines.length, col: 1 };
  };

  if (filePath.toLowerCase().endsWith(".json") && text.trim().length > 0) {
    try {
      JSON.parse(text);
    } catch (err) {
      const msg = String(err);
      const posMatch = msg.match(/position\s+(\d+)/i);
      const from = posMatch ? Math.min(Number(posMatch[1]), Math.max(0, text.length - 1)) : 0;
      const to = Math.min(text.length, from + 1);
      if (to > from) ranges.push({ from, to, severity: "error" });
      const lc = posToLineCol(from);
      items.push({
        id: `${filePath}:json:${lc.line}:${lc.col}`,
        path: filePath,
        line: lc.line,
        col: lc.col,
        severity: "error",
        message: msg.replace(/^SyntaxError:\s*/i, ""),
        source: "live",
      });
    }
    const trailingComma = /,\s*[}\]]/g;
    let tc: RegExpExecArray | null;
    while ((tc = trailingComma.exec(text)) !== null) {
      ranges.push({ from: tc.index, to: tc.index + 1, severity: "error" });
      const lc = posToLineCol(tc.index);
      items.push({
        id: `${filePath}:comma:${lc.line}:${lc.col}`,
        path: filePath,
        line: lc.line,
        col: lc.col,
        severity: "error",
        message: "Trailing comma in JSON",
        source: "live",
      });
    }
  }

  const todoRegex = /\b(?:TODO|FIXME)\b/g;
  let m: RegExpExecArray | null;
  while ((m = todoRegex.exec(text)) !== null) {
    ranges.push({ from: m.index, to: m.index + m[0].length, severity: "warning" });
    const lc = posToLineCol(m.index);
    items.push({
      id: `${filePath}:todo:${lc.line}:${lc.col}`,
      path: filePath,
      line: lc.line,
      col: lc.col,
      severity: "warning",
      message: `${m[0]}: ${lines[lc.line - 1]?.trim().slice(0, 80) ?? ""}`,
      source: "live",
    });
  }

  ranges.sort((a, b) => a.from - b.from);
  return { ranges, items };
}

function makeDiagPlugin(
  getPath: () => string,
  getEscalated: () => boolean,
  getQuiet: () => boolean,
  getBuildIssues: () => DiagnosticItem[],
  onItems: (path: string, items: DiagnosticItem[]) => void,
): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = this.build(view);
      }
      update(update: ViewUpdate) {
        if (update.docChanged) {
          this.decorations = this.build(update.view);
        }
      }
      build(view: EditorView): DecorationSet {
        const path = getPath();
        const text = view.state.doc.toString();
        const escalated = getEscalated();
        const quiet = getQuiet();

        const live = quiet ? scanDiagnostics(text, path) : { ranges: [], items: [] };
        onItems(path, live.items);

        const allRanges: { from: number; to: number; severity: "error" | "warning"; loud: boolean }[] = live.ranges.map(
          (r) => ({ ...r, loud: escalated }),
        );

        if (escalated) {
          const normPath = path.replace(/\\/g, "/").toLowerCase();
          for (const bi of getBuildIssues()) {
            if (bi.path.replace(/\\/g, "/").toLowerCase() !== normPath) continue;
            if (bi.line < 1 || bi.line > view.state.doc.lines) continue;
            const ln = view.state.doc.line(bi.line);
            const from = Math.min(ln.to, ln.from + Math.max(0, bi.col - 1));
            const to = Math.max(from + 1, ln.to);
            if (ln.to > ln.from) {
              allRanges.push({
                from: Math.min(from, ln.to - 1),
                to: Math.min(to, ln.to),
                severity: bi.severity,
                loud: true,
              });
            }
          }
        }

        allRanges.sort((a, b) => a.from - b.from || a.to - b.to);
        const builder = new RangeSetBuilder<Decoration>();
        let prevEnd = 0;
        for (const r of allRanges) {
          const from = Math.max(r.from, prevEnd);
          if (r.to > from && r.to <= text.length) {
            const mark =
              r.severity === "error"
                ? r.loud
                  ? loudErrMark
                  : quietErrMark
                : r.loud
                  ? loudWarnMark
                  : quietWarnMark;
            builder.add(from, r.to, mark);
            prevEnd = r.to;
          }
        }
        return builder.finish();
      }
    },
    { decorations: (v) => v.decorations },
  );
}

class BreakpointMarker extends GutterMarker {
  constructor(private enabled: boolean) {
    super();
  }
  toDOM(): HTMLElement {
    const el = document.createElement("div");
    el.className = "cm-bp-marker" + (this.enabled ? "" : " disabled");
    return el;
  }
  eq(other: BreakpointMarker): boolean {
    return other.enabled === this.enabled;
  }
}

const setBreakpointsEffect = StateEffect.define<{ line: number; enabled: boolean }[]>();

const breakpointField = StateField.define<{ line: number; enabled: boolean }[]>({
  create: () => [],
  update(val, tr) {
    for (const e of tr.effects) {
      if (e.is(setBreakpointsEffect)) return e.value;
    }
    return val;
  },
});

function makeBreakpointGutter(getPath: () => string, onToggle: (path: string, line: number) => void): Extension {
  return gutter({
    class: "cm-breakpoint-gutter",
    markers: (view) => {
      const bps = view.state.field(breakpointField, false) ?? [];
      const builder = new RangeSetBuilder<GutterMarker>();
      const sorted = [...bps].sort((a, b) => a.line - b.line);
      for (const bp of sorted) {
        if (bp.line < 1 || bp.line > view.state.doc.lines) continue;
        const ln = view.state.doc.line(bp.line);
        builder.add(ln.from, ln.from, new BreakpointMarker(bp.enabled));
      }
      return builder.finish();
    },
    domEventHandlers: {
      mousedown(view, line) {
        const path = getPath();
        if (!path) return false;
        const lineNum = view.state.doc.lineAt(line.from).number;
        onToggle(path, lineNum);
        return true;
      },
    },
  });
}

class ColorSwatchWidget extends WidgetType {
  constructor(private color: string) {
    super();
  }
  toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-color-swatch";
    span.style.backgroundColor = this.color;
    span.title = this.color;
    return span;
  }
  eq(other: ColorSwatchWidget): boolean {
    return other.color === this.color;
  }
}

const cssColorRegex = /#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*[\d.]+)?\s*\)/g;

const cssColorSwatches = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = this.build(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = this.build(update.view);
      }
    }
    build(view: EditorView): DecorationSet {
      const builder = new RangeSetBuilder<Decoration>();
      for (const { from, to } of view.visibleRanges) {
        const text = view.state.doc.sliceString(from, to);
        cssColorRegex.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = cssColorRegex.exec(text)) !== null) {
          const pos = from + m.index;
          builder.add(pos, pos, Decoration.widget({ widget: new ColorSwatchWidget(m[0]), side: -1 }));
        }
      }
      return builder.finish();
    }
  },
  { decorations: (v) => v.decorations },
);

function handleSmartEnter(view: EditorView, path: string): boolean {
  const lower = path.toLowerCase();
  const { state } = view;
  const sel = state.selection.main;
  if (!sel.empty) return false;

  const line = state.doc.lineAt(sel.head);
  const before = line.text.slice(0, sel.head - line.from);

  if (lower.endsWith(".md") || lower.endsWith(".mdx")) {
    const taskMatch = before.match(/^(\s*[-*]\s+\[[ xX]\]\s+)(.*)$/);
    if (taskMatch) {
      if (!taskMatch[2].trim()) {
        view.dispatch({ changes: { from: line.from, to: sel.head, insert: "" } });
        return true;
      }
      const next = `\n${taskMatch[1].replace(/\[[xX]\]/, "[ ]")}`;
      view.dispatch({ changes: { from: sel.head, insert: next }, selection: { anchor: sel.head + next.length } });
      return true;
    }
    const bulletMatch = before.match(/^(\s*[-*]\s+)(.*)$/);
    if (bulletMatch) {
      if (!bulletMatch[2].trim()) {
        view.dispatch({ changes: { from: line.from, to: sel.head, insert: "" } });
        return true;
      }
      const next = `\n${bulletMatch[1]}`;
      view.dispatch({ changes: { from: sel.head, insert: next }, selection: { anchor: sel.head + next.length } });
      return true;
    }
    const numMatch = before.match(/^(\s*)(\d+)(\.\s+)(.*)$/);
    if (numMatch) {
      if (!numMatch[4].trim()) {
        view.dispatch({ changes: { from: line.from, to: sel.head, insert: "" } });
        return true;
      }
      const next = `\n${numMatch[1]}${Number(numMatch[2]) + 1}${numMatch[3]}`;
      view.dispatch({ changes: { from: sel.head, insert: next }, selection: { anchor: sel.head + next.length } });
      return true;
    }
  }

  if (lower.endsWith(".rs")) {
    const docMatch = before.match(/^(\s*\/\/[/!]\s?)/);
    if (docMatch) {
      const next = `\n${docMatch[1]}`;
      view.dispatch({ changes: { from: sel.head, insert: next }, selection: { anchor: sel.head + next.length } });
      return true;
    }
  }

  if (
    lower.endsWith(".ts") ||
    lower.endsWith(".tsx") ||
    lower.endsWith(".js") ||
    lower.endsWith(".jsx") ||
    lower.endsWith(".rs") ||
    lower.endsWith(".css") ||
    lower.endsWith(".scss")
  ) {
    const jsdocStart = before.match(/^(\s*)\/\*\*(?!.*\*\/)/);
    if (jsdocStart) {
      const next = `\n${jsdocStart[1]} * `;
      view.dispatch({ changes: { from: sel.head, insert: next }, selection: { anchor: sel.head + next.length } });
      return true;
    }
    const jsdocMid = before.match(/^(\s*\*\s?)(?!.*\*\/)/);
    if (jsdocMid && line.text.trimStart().startsWith("*")) {
      const next = `\n${jsdocMid[1]}`;
      view.dispatch({ changes: { from: sel.head, insert: next }, selection: { anchor: sel.head + next.length } });
      return true;
    }
  }

  return false;
}

function toggleMarkdownCheckbox(view: EditorView): boolean {
  const { state } = view;
  const line = state.doc.lineAt(state.selection.main.head);
  const m = line.text.match(/^(\s*[-*]\s+\[)([ xX])(\])/);
  if (!m) return false;
  const from = line.from + m[1].length;
  const next = m[2] === " " ? "x" : " ";
  view.dispatch({ changes: { from, to: from + 1, insert: next } });
  return true;
}

function languageSnippets(path: string) {
  const lower = path.toLowerCase();
  if (lower.endsWith(".ts") || lower.endsWith(".tsx") || lower.endsWith(".js") || lower.endsWith(".jsx")) {
    return [
      snippetCompletion("function ${name}(${params}) {\n  ${}\n}", { label: "fn", detail: "function", type: "snippet" }),
      snippetCompletion("const ${name} = (${params}) => {\n  ${}\n};", { label: "afn", detail: "arrow fn", type: "snippet" }),
      snippetCompletion("console.log(${value});", { label: "log", detail: "console.log", type: "snippet" }),
      snippetCompletion("if (${cond}) {\n  ${}\n}", { label: "if", detail: "if block", type: "snippet" }),
      snippetCompletion("try {\n  ${}\n} catch (${err}) {\n  ${}\n}", { label: "try", detail: "try/catch", type: "snippet" }),
      snippetCompletion("interface ${Name} {\n  ${}\n}", { label: "int", detail: "interface", type: "snippet" }),
    ];
  }
  if (lower.endsWith(".rs")) {
    return [
      snippetCompletion("fn ${name}(${params}) {\n    ${}\n}", { label: "fn", detail: "function", type: "snippet" }),
      snippetCompletion("pub fn ${name}(${params}) -> ${Ret} {\n    ${}\n}", { label: "pfn", detail: "pub fn", type: "snippet" }),
      snippetCompletion("struct ${Name} {\n    ${}\n}", { label: "struct", detail: "struct", type: "snippet" }),
      snippetCompletion("impl ${Name} {\n    ${}\n}", { label: "impl", detail: "impl block", type: "snippet" }),
      snippetCompletion("match ${expr} {\n    ${} => {},\n}", { label: "match", detail: "match", type: "snippet" }),
      snippetCompletion('println!("${}");', { label: "pr", detail: "println!", type: "snippet" }),
    ];
  }
  if (lower.endsWith(".py")) {
    return [
      snippetCompletion("def ${name}(${params}):\n    ${pass}", { label: "def", detail: "function", type: "snippet" }),
      snippetCompletion("class ${Name}:\n    def __init__(self):\n        ${pass}", { label: "class", detail: "class", type: "snippet" }),
      snippetCompletion('if __name__ == "__main__":\n    ${main()}', { label: "main", detail: "entrypoint", type: "snippet" }),
    ];
  }
  if (lower.endsWith(".c") || lower.endsWith(".cpp") || lower.endsWith(".cc") || lower.endsWith(".h") || lower.endsWith(".hpp")) {
    return [
      snippetCompletion("int main(int argc, char** argv) {\n    ${}\n    return 0;\n}", { label: "main", detail: "main()", type: "snippet" }),
      snippetCompletion("for (int ${i} = 0; ${i} < ${n}; ++${i}) {\n    ${}\n}", { label: "for", detail: "for loop", type: "snippet" }),
      snippetCompletion("struct ${Name} {\n    ${}\n};", { label: "struct", detail: "struct", type: "snippet" }),
    ];
  }
  return [];
}

function makeSnippetSource(getPath: () => string) {
  return (context: CompletionContext) => {
    const word = context.matchBefore(/\w+/);
    if (!word && !context.explicit) return null;
    const options = languageSnippets(getPath());
    if (options.length === 0) return null;
    return { from: word ? word.from : context.pos, options };
  };
}

function isAngleBracketLang(path: string): boolean {
  const lower = path.toLowerCase();
  return (
    lower.endsWith(".rs") ||
    lower.endsWith(".c") ||
    lower.endsWith(".cpp") ||
    lower.endsWith(".cc") ||
    lower.endsWith(".cxx") ||
    lower.endsWith(".h") ||
    lower.endsWith(".hpp")
  );
}

export function languageLabelForPath(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith(".ts") || lower.endsWith(".mts")) return "TypeScript";
  if (lower.endsWith(".tsx")) return "TypeScript React";
  if (lower.endsWith(".js") || lower.endsWith(".mjs") || lower.endsWith(".cjs")) return "JavaScript";
  if (lower.endsWith(".jsx")) return "JavaScript React";
  if (lower.endsWith(".rs")) return "Rust";
  if (lower.endsWith(".py")) return "Python";
  if (lower.endsWith(".c") || lower.endsWith(".h")) return "C";
  if (lower.endsWith(".cpp") || lower.endsWith(".cc") || lower.endsWith(".cxx") || lower.endsWith(".hpp")) return "C++";
  if (lower.endsWith(".json")) return "JSON";
  if (lower.endsWith(".toml")) return "TOML";
  if (lower.endsWith(".yaml") || lower.endsWith(".yml")) return "YAML";
  if (lower.endsWith(".css") || lower.endsWith(".scss") || lower.endsWith(".less")) return "CSS";
  if (lower.endsWith(".html") || lower.endsWith(".htm")) return "HTML";
  if (lower.endsWith(".xml") || lower.endsWith(".svg")) return "XML";
  if (lower.endsWith(".md") || lower.endsWith(".mdx")) return "Markdown";
  if (lower.endsWith(".ps1") || lower.endsWith(".sh") || lower.endsWith(".bash")) return "Shell Script";
  return "Plain Text";
}

function languageForPath(path: string): Extension {
  const lower = path.toLowerCase();
  if (lower.endsWith(".ts") || lower.endsWith(".tsx") || lower.endsWith(".mts")) {
    return javascript({ typescript: true, jsx: lower.endsWith(".tsx") });
  }
  if (lower.endsWith(".js") || lower.endsWith(".jsx") || lower.endsWith(".mjs") || lower.endsWith(".cjs")) {
    return javascript({ jsx: lower.endsWith(".jsx") });
  }
  if (lower.endsWith(".rs")) return rust();
  if (
    lower.endsWith(".c") ||
    lower.endsWith(".cpp") ||
    lower.endsWith(".cc") ||
    lower.endsWith(".cxx") ||
    lower.endsWith(".h") ||
    lower.endsWith(".hpp")
  ) {
    return cpp();
  }
  if (lower.endsWith(".py")) return python();
  if (lower.endsWith(".json") || lower.endsWith(".toml")) return json();
  if (lower.endsWith(".yaml") || lower.endsWith(".yml")) return yaml();
  if (lower.endsWith(".css") || lower.endsWith(".scss") || lower.endsWith(".less")) {
    return [css(), cssColorSwatches];
  }
  if (lower.endsWith(".html") || lower.endsWith(".htm")) {
    return [html({ autoCloseTags: true }), cssColorSwatches];
  }
  if (lower.endsWith(".xml") || lower.endsWith(".svg")) return xml();
  if (lower.endsWith(".md") || lower.endsWith(".mdx")) return markdown();
  return [];
}

export function extractSymbols(path: string, content: string): SymbolEntry[] {
  const lower = path.toLowerCase();
  const lines = content.split("\n");
  const out: SymbolEntry[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const ln = i + 1;

    if (lower.endsWith(".md") || lower.endsWith(".mdx")) {
      const h = line.match(/^(#{1,3})\s+(.+)/);
      if (h) out.push({ name: h[2].trim(), kind: `H${h[1].length}`, line: ln });
      continue;
    }

    if (lower.endsWith(".rs")) {
      const fn = line.match(/^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:unsafe\s+)?fn\s+([A-Za-z_]\w*)/);
      if (fn) {
        out.push({ name: fn[1], kind: "fn", line: ln });
        continue;
      }
      const st = line.match(/^\s*(?:pub(?:\([^)]*\))?\s+)?(struct|enum|trait|mod)\s+([A-Za-z_]\w*)/);
      if (st) {
        out.push({ name: st[2], kind: st[1], line: ln });
        continue;
      }
      const im = line.match(/^\s*impl(?:<[^>]*>)?\s+([A-Za-z_][\w:<>]*)/);
      if (im) out.push({ name: `impl ${im[1]}`, kind: "impl", line: ln });
      continue;
    }

    if (lower.endsWith(".py")) {
      const pm = line.match(/^\s*(def|class)\s+([A-Za-z_]\w*)/);
      if (pm) out.push({ name: pm[2], kind: pm[1], line: ln });
      continue;
    }

    if (lower.endsWith(".css") || lower.endsWith(".scss")) {
      const sel = line.match(/^([.#][A-Za-z0-9_-][^{,]*)\s*\{/);
      if (sel) out.push({ name: sel[1].trim(), kind: "style", line: ln });
      continue;
    }

    const fnDecl = line.match(/^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/);
    if (fnDecl) {
      out.push({ name: fnDecl[1], kind: "fn", line: ln });
      continue;
    }
    const typeDecl = line.match(/^\s*(?:export\s+)?(?:declare\s+)?(class|interface|type|enum)\s+([A-Za-z_$][\w$]*)/);
    if (typeDecl) {
      out.push({ name: typeDecl[2], kind: typeDecl[1], line: ln });
      continue;
    }
    const constFn = line.match(/^\s*(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?\(/);
    if (constFn) out.push({ name: constFn[1], kind: "fn", line: ln });
  }

  return out;
}

export interface EditorCallbacks {
  onChange: (path: string, content: string) => void;
  onSave: () => void;
  onCursor: (line: number, col: number, sel: { chars: number; lines: number; text: string }) => void;
  onDiagnostics: (path: string, items: DiagnosticItem[]) => void;
  onToggleBreakpoint: (path: string, line: number) => void;
}

export class CodeEditor {
  private view: EditorView;
  private langCompartment = new Compartment();
  private indentCompartment = new Compartment();
  private wrapCompartment = new Compartment();
  private diagCompartment = new Compartment();
  private currentPath = "";
  private suppressChange = false;
  private quietEnabled = true;
  private escalated = false;
  private buildIssues: DiagnosticItem[] = [];
  private callbacks: EditorCallbacks;
  private tabPositions = new Map<string, { anchor: number; head: number; scrollTop: number; scrollLeft: number }>();

  constructor(parent: HTMLElement, callbacks: EditorCallbacks) {
    this.callbacks = callbacks;

    const extensions: Extension[] = [
      breakpointField,
      makeBreakpointGutter(() => this.currentPath, callbacks.onToggleBreakpoint),
      lineNumbers(),
      foldGutter({ openText: "⌄", closedText: "›" }),
      highlightActiveLine(),
      highlightActiveLineGutter(),
      highlightSelectionMatches(),
      history(),
      indentOnInput(),
      bracketMatching(),
      closeBrackets(),
      autocompletion({ activateOnTyping: true }),
      EditorState.languageData.of(() => [{ autocomplete: makeSnippetSource(() => this.currentPath) }]),
      EditorView.inputHandler.of((view, from, to, text) => {
        if (text === "<" && from === to && isAngleBracketLang(this.currentPath)) {
          const prevChar = from > 0 ? view.state.doc.sliceString(from - 1, from) : "";
          if (/[A-Za-z0-9_:]/.test(prevChar)) {
            view.dispatch({
              changes: { from, to, insert: "<>" },
              selection: { anchor: from + 1 },
            });
            return true;
          }
        }
        return false;
      }),
      rectangularSelection(),
      EditorState.allowMultipleSelections.of(true),
      scrollPastEnd(),
      baseTheme,
      syntaxHighlighting(editorHighlight),
      this.langCompartment.of([]),
      this.indentCompartment.of([EditorState.tabSize.of(2), indentUnit.of("  ")]),
      this.wrapCompartment.of([]),
      this.diagCompartment.of(
        makeDiagPlugin(
          () => this.currentPath,
          () => this.escalated,
          () => this.quietEnabled,
          () => this.buildIssues,
          callbacks.onDiagnostics,
        ),
      ),
      keymap.of([
        {
          key: "Mod-s",
          run: () => {
            callbacks.onSave();
            return true;
          },
        },
        { key: "Mod-g", run: gotoLine },
        { key: "Enter", run: (v) => handleSmartEnter(v, this.currentPath) },
        { key: "Mod-Shift-x", run: toggleMarkdownCheckbox },
        { key: "Mod-/", run: toggleComment },
        { key: "Mod-d", run: selectNextOccurrence },
        { key: "Alt-ArrowUp", run: moveLineUp },
        { key: "Alt-ArrowDown", run: moveLineDown },
        { key: "Shift-Alt-ArrowUp", run: copyLineUp },
        { key: "Shift-Alt-ArrowDown", run: copyLineDown },
        indentWithTab,
        ...closeBracketsKeymap,
        ...completionKeymap,
        ...foldKeymap,
        ...defaultKeymap,
        ...historyKeymap,
        ...searchKeymap,
      ]),
      EditorView.updateListener.of((update) => {
        if (update.selectionSet || update.docChanged) {
          const sel = update.state.selection.main;
          const line = update.state.doc.lineAt(sel.head);
          const selText = sel.empty ? "" : update.state.doc.sliceString(sel.from, sel.to);
          const selLines = sel.empty ? 0 : selText.split("\n").length;
          callbacks.onCursor(line.number, sel.head - line.from + 1, {
            chars: selText.length,
            lines: selLines,
            text: selText.slice(0, 180),
          });
        }
        if (update.docChanged && !this.suppressChange && this.currentPath) {
          callbacks.onChange(this.currentPath, update.state.doc.toString());
        }
      }),
    ];

    this.view = new EditorView({
      state: EditorState.create({ doc: "", extensions }),
      parent,
    });
  }

  open(path: string, content: string, indentWidth = 2, breakpoints: { line: number; enabled: boolean }[] = []): void {
    if (this.currentPath) {
      const sel = this.view.state.selection.main;
      this.tabPositions.set(this.currentPath, {
        anchor: sel.anchor,
        head: sel.head,
        scrollTop: this.view.scrollDOM.scrollTop,
        scrollLeft: this.view.scrollDOM.scrollLeft,
      });
    }

    this.suppressChange = true;
    this.currentPath = path;
    const saved = this.tabPositions.get(path);
    const maxLen = content.length;
    const selection = saved
      ? {
          anchor: Math.min(saved.anchor, maxLen),
          head: Math.min(saved.head, maxLen),
        }
      : { anchor: 0 };

    const unit = " ".repeat(Math.max(1, indentWidth));
    this.view.dispatch({
      changes: { from: 0, to: this.view.state.doc.length, insert: content },
      selection,
      effects: [
        this.langCompartment.reconfigure(languageForPath(path)),
        this.indentCompartment.reconfigure([EditorState.tabSize.of(indentWidth), indentUnit.of(unit)]),
        setBreakpointsEffect.of(breakpoints),
        this.diagCompartment.reconfigure(
          makeDiagPlugin(
            () => this.currentPath,
            () => this.escalated,
            () => this.quietEnabled,
            () => this.buildIssues,
            this.callbacks.onDiagnostics,
          ),
        ),
      ],
    });
    if (saved) {
      requestAnimationFrame(() => {
        this.view.scrollDOM.scrollTop = saved.scrollTop;
        this.view.scrollDOM.scrollLeft = saved.scrollLeft;
      });
    }
    this.suppressChange = false;
  }

  replaceContent(path: string, content: string): void {
    if (this.currentPath !== path) return;
    if (this.view.state.doc.toString() === content) return;
    this.suppressChange = true;
    this.view.dispatch({
      changes: { from: 0, to: this.view.state.doc.length, insert: content },
    });
    this.suppressChange = false;
  }

  setIndentWidth(width: number): void {
    const unit = " ".repeat(Math.max(1, width));
    this.view.dispatch({
      effects: this.indentCompartment.reconfigure([EditorState.tabSize.of(width), indentUnit.of(unit)]),
    });
  }

  setLineWrapping(enabled: boolean): void {
    this.view.dispatch({
      effects: this.wrapCompartment.reconfigure(enabled ? EditorView.lineWrapping : []),
    });
  }

  setQuietDiagnostics(enabled: boolean): void {
    this.quietEnabled = enabled;
    this.reconfigureDiag();
  }

  setEscalatedDiagnostics(escalated: boolean, buildIssues: DiagnosticItem[]): void {
    this.escalated = escalated;
    this.buildIssues = buildIssues;
    this.reconfigureDiag();
  }

  private reconfigureDiag(): void {
    this.view.dispatch({
      effects: this.diagCompartment.reconfigure(
        makeDiagPlugin(
          () => this.currentPath,
          () => this.escalated,
          () => this.quietEnabled,
          () => this.buildIssues,
          this.callbacks.onDiagnostics,
        ),
      ),
    });
  }

  setBreakpoints(bps: { line: number; enabled: boolean }[]): void {
    this.view.dispatch({ effects: setBreakpointsEffect.of(bps) });
  }

  revealLine(line: number, col = 1): void {
    const safeLine = Math.max(1, Math.min(this.view.state.doc.lines, line));
    const ln = this.view.state.doc.line(safeLine);
    const pos = Math.min(ln.to, ln.from + Math.max(0, col - 1));
    this.view.dispatch({
      selection: { anchor: pos },
      effects: EditorView.scrollIntoView(pos, { y: "center" }),
    });
    this.view.focus();
  }

  refreshMeasure(): void {
    this.view.requestMeasure();
  }

  getPath(): string {
    return this.currentPath;
  }

  getContent(): string {
    return this.view.state.doc.toString();
  }

  getWordAtCursor(): string {
    const sel = this.view.state.selection.main;
    if (!sel.empty) return this.view.state.doc.sliceString(sel.from, sel.to).trim();
    const word = this.view.state.wordAt(sel.head);
    return word ? this.view.state.doc.sliceString(word.from, word.to) : "";
  }

  focus(): void {
    this.view.focus();
  }

  destroy(): void {
    this.view.destroy();
  }
}
