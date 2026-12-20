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
import { Compartment, EditorState, type Extension, RangeSetBuilder } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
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

const editorHighlight = HighlightStyle.define([
  // Keywords & control flow
  { tag: [tags.keyword, tags.controlKeyword, tags.definitionKeyword, tags.moduleKeyword, tags.operatorKeyword, tags.modifier], color: "var(--syn-keyword)", fontWeight: "500" },
  { tag: [tags.self, tags.bool, tags.null, tags.atom], color: "var(--syn-keyword)", fontWeight: "500" },

  // Types, classes, namespaces, built-ins
  { tag: [tags.typeName, tags.className, tags.namespace, tags.typeOperator], color: "var(--syn-type)" },
  { tag: [tags.standard(tags.typeName), tags.standard(tags.variableName)], color: "var(--syn-builtin)" },

  // Functions & methods
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.function(tags.definition(tags.variableName)), tags.function(tags.definition(tags.propertyName))], color: "var(--syn-func)" },

  // Identifiers, properties, constants, labels
  { tag: [tags.name, tags.variableName], color: "var(--syn-ident)" },
  { tag: [tags.propertyName, tags.definition(tags.propertyName)], color: "var(--syn-property)" },
  { tag: [tags.constant(tags.variableName), tags.special(tags.variableName)], color: "var(--syn-constant)" },
  { tag: [tags.labelName], color: "var(--syn-macro)" },

  // Macros, decorators, annotations, preprocessor
  { tag: [tags.macroName, tags.annotation, tags.processingInstruction, tags.meta], color: "var(--syn-macro)" },

  // Strings, escapes, regex, URLs
  { tag: [tags.string, tags.character, tags.docString], color: "var(--syn-string)" },
  { tag: [tags.special(tags.string), tags.escape], color: "var(--syn-macro)", fontWeight: "500" },
  { tag: [tags.regexp], color: "var(--syn-regexp)" },
  { tag: [tags.url, tags.link], color: "var(--syn-type)", textDecoration: "underline", textUnderlineOffset: "2px" },

  // Numbers, units, colors
  { tag: [tags.number, tags.integer, tags.float, tags.unit], color: "var(--syn-number)" },
  { tag: [tags.color], color: "var(--syn-constant)" },

  // Markup (HTML / JSX / XML / SVG)
  { tag: [tags.tagName], color: "var(--syn-tag)" },
  { tag: [tags.attributeName], color: "var(--syn-attr)" },
  { tag: [tags.attributeValue], color: "var(--syn-string)" },
  { tag: [tags.angleBracket], color: "var(--syn-operator)" },

  // Comments
  { tag: [tags.comment, tags.lineComment, tags.blockComment, tags.docComment], color: "var(--syn-comment)", fontStyle: "italic" },

  // Operators & punctuation
  { tag: [tags.operator, tags.compareOperator, tags.logicOperator, tags.arithmeticOperator, tags.definitionOperator, tags.derefOperator, tags.punctuation, tags.separator, tags.bracket, tags.brace, tags.squareBracket, tags.paren], color: "var(--syn-operator)" },

  // Markdown
  { tag: [tags.heading], color: "var(--syn-keyword)", fontWeight: "600" },
  { tag: [tags.strong], fontWeight: "700", color: "var(--fg-primary)" },
  { tag: [tags.emphasis], fontStyle: "italic" },
  { tag: [tags.strikethrough], textDecoration: "line-through", color: "var(--fg-dim)" },
  { tag: [tags.monospace], color: "var(--syn-func)" },
  { tag: [tags.quote], color: "var(--syn-comment)", fontStyle: "italic" },

  // Invalid / syntax errors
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

function scanQuietDiagnostics(
  text: string,
  filePath: string,
): { ranges: { from: number; to: number; severity: "err" | "warn" }[]; errors: number; warnings: number } {
  const ranges: { from: number; to: number; severity: "err" | "warn" }[] = [];
  let errors = 0;
  let warnings = 0;

  if (filePath.toLowerCase().endsWith(".json") && text.trim().length > 0) {
    try {
      JSON.parse(text);
    } catch (err) {
      const msg = String(err);
      const posMatch = msg.match(/position\s+(\d+)/i);
      const from = posMatch ? Math.min(Number(posMatch[1]), Math.max(0, text.length - 1)) : 0;
      const to = Math.min(text.length, from + 1);
      if (to > from) ranges.push({ from, to, severity: "err" });
      errors++;
    }
    const trailingComma = /,\s*[}\]]/g;
    let tc: RegExpExecArray | null;
    while ((tc = trailingComma.exec(text)) !== null) {
      ranges.push({ from: tc.index, to: tc.index + 1, severity: "err" });
      errors++;
    }
  }

  const todoRegex = /\b(?:TODO|FIXME)\b/g;
  let m: RegExpExecArray | null;
  while ((m = todoRegex.exec(text)) !== null) {
    ranges.push({ from: m.index, to: m.index + m[0].length, severity: "warn" });
    warnings++;
  }

  ranges.sort((a, b) => a.from - b.from);
  return { ranges, errors, warnings };
}

function makeQuietPlugin(
  getPath: () => string,
  onCounts: (errors: number, warnings: number) => void,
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
        const text = view.state.doc.toString();
        const { ranges, errors, warnings } = scanQuietDiagnostics(text, getPath());
        onCounts(errors, warnings);
        const builder = new RangeSetBuilder<Decoration>();
        for (const r of ranges) {
          if (r.to > r.from && r.to <= text.length) {
            builder.add(r.from, r.to, r.severity === "err" ? quietErrMark : quietWarnMark);
          }
        }
        return builder.finish();
      }
    },
    { decorations: (v) => v.decorations },
  );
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

  // Markdown list & checkbox continuation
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

  // Rust doc-comment continuation (/// or //!)
  if (lower.endsWith(".rs")) {
    const docMatch = before.match(/^(\s*\/\/[\/!]\s?)/);
    if (docMatch) {
      const next = `\n${docMatch[1]}`;
      view.dispatch({ changes: { from: sel.head, insert: next }, selection: { anchor: sel.head + next.length } });
      return true;
    }
  }

  // JSDoc / block-comment continuation (/** -> * )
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
      snippetCompletion("println!(\"${}\");", { label: "pr", detail: "println!", type: "snippet" }),
    ];
  }
  if (lower.endsWith(".py")) {
    return [
      snippetCompletion("def ${name}(${params}):\n    ${pass}", { label: "def", detail: "function", type: "snippet" }),
      snippetCompletion("class ${Name}:\n    def __init__(self):\n        ${pass}", { label: "class", detail: "class", type: "snippet" }),
      snippetCompletion("if __name__ == \"__main__\":\n    ${main()}", { label: "main", detail: "entrypoint", type: "snippet" }),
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
    return {
      from: word ? word.from : context.pos,
      options,
    };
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

function languageForPath(path: string): Extension {
  const lower = path.toLowerCase();
  if (lower.endsWith(".ts") || lower.endsWith(".tsx") || lower.endsWith(".mts")) {
    return [
      javascript({ typescript: true, jsx: lower.endsWith(".tsx") }),
      EditorState.tabSize.of(2),
      indentUnit.of("  "),
    ];
  }
  if (lower.endsWith(".js") || lower.endsWith(".jsx") || lower.endsWith(".mjs") || lower.endsWith(".cjs")) {
    return [
      javascript({ jsx: lower.endsWith(".jsx") }),
      EditorState.tabSize.of(2),
      indentUnit.of("  "),
    ];
  }
  if (lower.endsWith(".rs")) {
    return [rust(), EditorState.tabSize.of(4), indentUnit.of("    ")];
  }
  if (
    lower.endsWith(".c") ||
    lower.endsWith(".cpp") ||
    lower.endsWith(".cc") ||
    lower.endsWith(".cxx") ||
    lower.endsWith(".h") ||
    lower.endsWith(".hpp")
  ) {
    return [cpp(), EditorState.tabSize.of(4), indentUnit.of("    ")];
  }
  if (lower.endsWith(".py")) {
    return [python(), EditorState.tabSize.of(4), indentUnit.of("    ")];
  }
  if (lower.endsWith(".json") || lower.endsWith(".toml")) {
    return [json(), EditorState.tabSize.of(2), indentUnit.of("  ")];
  }
  if (lower.endsWith(".yaml") || lower.endsWith(".yml")) {
    return [yaml(), EditorState.tabSize.of(2), indentUnit.of("  ")];
  }
  if (lower.endsWith(".css") || lower.endsWith(".scss") || lower.endsWith(".less")) {
    return [css(), cssColorSwatches, EditorState.tabSize.of(2), indentUnit.of("  ")];
  }
  if (lower.endsWith(".html") || lower.endsWith(".htm")) {
    return [html({ autoCloseTags: true }), cssColorSwatches, EditorState.tabSize.of(2), indentUnit.of("  ")];
  }
  if (lower.endsWith(".xml") || lower.endsWith(".svg")) {
    return [xml(), EditorState.tabSize.of(2), indentUnit.of("  ")];
  }
  if (lower.endsWith(".md") || lower.endsWith(".mdx")) {
    return [markdown(), EditorState.tabSize.of(2), indentUnit.of("  ")];
  }
  return [EditorState.tabSize.of(2), indentUnit.of("  ")];
}

export interface EditorCallbacks {
  onChange: (path: string, content: string) => void;
  onSave: () => void;
  onCursor: (line: number, col: number) => void;
  onDiagnostics: (errors: number, warnings: number) => void;
}

export class CodeEditor {
  private view: EditorView;
  private langCompartment = new Compartment();
  private diagCompartment = new Compartment();
  private currentPath = "";
  private suppressChange = false;
  private quietEnabled = true;
  private callbacks: EditorCallbacks;
  private tabPositions = new Map<string, { anchor: number; head: number; scrollTop: number; scrollLeft: number }>();

  constructor(parent: HTMLElement, callbacks: EditorCallbacks) {
    this.callbacks = callbacks;

    const extensions: Extension[] = [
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
      this.diagCompartment.of(makeQuietPlugin(() => this.currentPath, callbacks.onDiagnostics)),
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
          const head = update.state.selection.main.head;
          const line = update.state.doc.lineAt(head);
          callbacks.onCursor(line.number, head - line.from + 1);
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

  open(path: string, content: string): void {
    // Remember cursor and scroll position for the outgoing tab.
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

    this.view.dispatch({
      changes: { from: 0, to: this.view.state.doc.length, insert: content },
      selection,
      effects: [
        this.langCompartment.reconfigure(languageForPath(path)),
        this.diagCompartment.reconfigure(
          this.quietEnabled ? makeQuietPlugin(() => this.currentPath, this.callbacks.onDiagnostics) : [],
        ),
      ],
    });
    if (saved) {
      requestAnimationFrame(() => {
        this.view.scrollDOM.scrollTop = saved.scrollTop;
        this.view.scrollDOM.scrollLeft = saved.scrollLeft;
      });
    }
    if (!this.quietEnabled) this.callbacks.onDiagnostics(0, 0);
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

  setQuietDiagnostics(enabled: boolean): void {
    this.quietEnabled = enabled;
    this.view.dispatch({
      effects: this.diagCompartment.reconfigure(
        enabled ? makeQuietPlugin(() => this.currentPath, this.callbacks.onDiagnostics) : [],
      ),
    });
    if (!enabled) this.callbacks.onDiagnostics(0, 0);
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

  focus(): void {
    this.view.focus();
  }

  destroy(): void {
    this.view.destroy();
  }
}
