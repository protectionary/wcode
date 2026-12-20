import { languageLabelForPath } from "../editor";
import { icons } from "../icons";
import {
  activeFileBuffer,
  activeProvider,
  basename,
  getEffectiveThemePreset,
  notify,
  relativePath,
  state,
} from "../state";
import type { InspectorTab } from "../types";

export interface InspectorCallbacks {
  onChangeIndentWidth: (path: string, width: number) => void;
  onLoadFileHistory: (path: string) => void;
  onOpenAppearance: () => void;
  onOpenProviders: () => void;
  onGetWordAtCursor: () => string;
}

const INSPECTOR_TABS: { id: InspectorTab; label: string; shortcut: string; icon: () => string }[] = [
  { id: "file", label: "File Inspector", shortcut: "Ctrl+Alt+1", icon: icons.file },
  { id: "history", label: "History Inspector", shortcut: "Ctrl+Alt+2", icon: icons.clock },
  { id: "quick_help", label: "Quick Help Inspector", shortcut: "Ctrl+Alt+3", icon: icons.helpCircle },
  { id: "workspace", label: "Workspace & Agent Info", shortcut: "Ctrl+Alt+4", icon: icons.workspace },
];

const collapsedSections = new Set<string>();

export function renderInspector(cb: InspectorCallbacks): HTMLElement {
  const aside = document.createElement("aside");
  aside.className = "inspector" + (state.inspectorOpen ? "" : " collapsed");

  const stripWrap = document.createElement("div");
  stripWrap.className = "inspector-header";

  const strip = document.createElement("div");
  strip.className = "inspector-tabs";

  for (const t of INSPECTOR_TABS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "inspector-tab-btn" + (state.inspectorTab === t.id ? " active" : "");
    btn.title = `${t.label} (${t.shortcut})`;
    btn.innerHTML = t.icon();
    btn.onclick = () => {
      state.inspectorTab = t.id;
      if (t.id === "history") {
        const buf = activeFileBuffer();
        if (buf) cb.onLoadFileHistory(buf.path);
      }
      notify();
    };
    strip.append(btn);
  }
  stripWrap.append(strip);

  const activeMeta = INSPECTOR_TABS.find((t) => t.id === state.inspectorTab);
  if (activeMeta) {
    const tabTitle = document.createElement("div");
    tabTitle.className = "inspector-tab-title";
    tabTitle.textContent = activeMeta.label;
    stripWrap.append(tabTitle);
  }

  aside.append(stripWrap);

  const scroll = document.createElement("div");
  scroll.className = "inspector-scroll";

  switch (state.inspectorTab) {
    case "file":
      renderFileInspector(scroll, cb);
      break;
    case "history":
      renderHistoryInspector(scroll, cb);
      break;
    case "quick_help":
      renderQuickHelpInspector(scroll, cb);
      break;
    case "workspace":
      renderWorkspaceInspector(scroll, cb);
      break;
  }

  aside.append(scroll);
  return aside;
}

function disclosureSection(id: string, title: string, build: (body: HTMLElement) => void): HTMLElement {
  const sec = document.createElement("div");
  sec.className = "inspector-disclosure";
  const isCollapsed = collapsedSections.has(id);

  const head = document.createElement("button");
  head.type = "button";
  head.className = "inspector-disclosure-head";
  head.innerHTML = `${isCollapsed ? icons.chevRight() : icons.chevDown()}<span>${title}</span>`;
  head.onclick = () => {
    if (isCollapsed) collapsedSections.delete(id);
    else collapsedSections.add(id);
    notify();
  };
  sec.append(head);

  if (!isCollapsed) {
    const body = document.createElement("div");
    body.className = "inspector-disclosure-body";
    build(body);
    sec.append(body);
  }
  return sec;
}

function renderFileInspector(scroll: HTMLElement, cb: InspectorCallbacks): void {
  const buf = activeFileBuffer();

  if (!buf) {
    scroll.append(
      emptyInspectorCard(
        icons.file(),
        "No File Open",
        "Select a file in the navigator or open a folder to inspect metadata and editor settings.",
      ),
    );
    return;
  }

  scroll.append(
    disclosureSection("file-identity", "Identity and Type", (body) => {
      body.append(
        kv("Name", buf.name),
        kv("Type", languageLabelForPath(buf.path)),
        kv("Location", relativePath(state.workspace, buf.path)),
        kvCopyMiddle("Full Path", buf.path),
        kvBadge("Status", buf.dirty ? "Modified" : "Saved", buf.dirty ? "warn" : "ok"),
      );
    }),
    disclosureSection("file-text", "Text Settings", (body) => {
      body.append(kv("Encoding", buf.encoding));
      body.append(kv("Line Endings", buf.lineEnding));

      const indentRow = document.createElement("div");
      indentRow.className = "kv-row";
      const k = document.createElement("span");
      k.className = "k";
      k.textContent = "Indent Width";
      const sel = document.createElement("select");
      sel.className = "inspector-select";
      for (const w of [2, 4, 8]) {
        const opt = document.createElement("option");
        opt.value = String(w);
        opt.textContent = `${w} Spaces`;
        if (buf.indentWidth === w) opt.selected = true;
        sel.append(opt);
      }
      sel.onchange = () => cb.onChangeIndentWidth(buf.path, Number(sel.value));
      indentRow.append(k, sel);
      body.append(indentRow);

      const lineCount = buf.content.split("\n").length;
      body.append(kv("Lines", String(lineCount)));
      body.append(kv("Size", formatBytes(buf.content.length)));
    }),
  );
}

function emptyInspectorCard(iconHtml: string, title: string, subtitle: string): HTMLElement {
  const card = document.createElement("div");
  card.className = "inspector-empty";
  const ico = document.createElement("div");
  ico.className = "inspector-empty-icon";
  ico.innerHTML = iconHtml;
  const t = document.createElement("div");
  t.className = "inspector-empty-title";
  t.textContent = title;
  const sub = document.createElement("div");
  sub.className = "inspector-empty-sub";
  sub.textContent = subtitle;
  card.append(ico, t, sub);
  return card;
}

function kvBadge(k: string, v: string, tone: "ok" | "warn" | "info"): HTMLElement {
  const row = document.createElement("div");
  row.className = "kv-row";
  const ke = document.createElement("span");
  ke.className = "k";
  ke.textContent = k;
  const ve = document.createElement("span");
  ve.className = `inspector-badge ${tone}`;
  ve.textContent = v;
  row.append(ke, ve);
  return row;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function renderHistoryInspector(scroll: HTMLElement, cb: InspectorCallbacks): void {
  const buf = activeFileBuffer();
  if (!buf) {
    scroll.append(
      emptyInspectorCard(
        icons.clock(),
        "No File Selected",
        "Open a file inside a Git repository to view its recent commit history.",
      ),
    );
    return;
  }
  scroll.append(
    disclosureSection("history-commits", "File History", (body) => {
      const commits = state.fileHistory[buf.path];
      if (!commits) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "btn-pill-sm";
        btn.textContent = "Load Git History";
        btn.onclick = () => cb.onLoadFileHistory(buf.path);
        body.append(btn);
        return;
      }
      if (commits.length === 0) {
        body.append(kv("Commits", "No History Found"));
        return;
      }
      for (const c of commits) {
        const row = document.createElement("div");
        row.className = "commit-row";
        row.innerHTML = `<div class="commit-subj">${escapeText(c.subject)}</div><div class="commit-meta"><span>${escapeText(c.shortHash)} · ${escapeText(c.author)}</span><span>${escapeText(c.date)}</span></div>`;
        row.title = "Click to Copy Commit Hash";
        row.style.cursor = "pointer";
        row.onclick = () => void navigator.clipboard?.writeText(c.hash);
        body.append(row);
      }
    }),
  );
}

function renderQuickHelpInspector(scroll: HTMLElement, cb: InspectorCallbacks): void {
  const buf = activeFileBuffer();
  const word = cb.onGetWordAtCursor();

  scroll.append(
    disclosureSection("qh-symbol", "Symbol Summary", (body) => {
      if (!buf) {
        body.append(kv("Symbol", "No File Open"));
        return;
      }
      body.append(kv("Token", word || "None"));
      body.append(kv("Language", languageLabelForPath(buf.path)));
      body.append(kv("Cursor", `Ln ${state.cursor.line}, Col ${state.cursor.col}`));
    }),
    disclosureSection("qh-selection", "Active Selection", (body) => {
      if (state.selectionInfo.chars === 0) {
        body.append(kv("Selection", "Empty"));
        return;
      }
      body.append(kv("Characters", String(state.selectionInfo.chars)));
      body.append(kv("Lines", String(state.selectionInfo.lines)));
      if (state.selectionInfo.text) {
        const pre = document.createElement("pre");
        pre.className = "preview-code";
        pre.style.fontSize = "11px";
        pre.style.padding = "7px 8px";
        pre.textContent = state.selectionInfo.text;
        body.append(pre);
      }
    }),
    disclosureSection("qh-reference", "Language Reference", (body) => {
      const lang = buf ? languageLabelForPath(buf.path) : "Plain Text";
      const note = document.createElement("div");
      note.style.fontSize = "12px";
      note.style.color = "var(--fg-secondary)";
      note.style.lineHeight = "1.45";
      note.textContent = `${lang} syntax highlighting, smart enter, bracket matching, and inline diagnostics are active via CodeMirror 6.`;
      body.append(note);
    }),
  );
}

function renderWorkspaceInspector(scroll: HTMLElement, cb: InspectorCallbacks): void {
  const prov = activeProvider();
  const runningCount = state.conversations.filter(
    (c) => !c.archived && (c.status === "streaming" || c.status === "connecting"),
  ).length;
  const waitingCount = state.conversations.filter(
    (c) => !c.archived && c.status === "waiting_permission",
  ).length;
  const wsOverride = state.workspace ? state.config.workspaceThemes[state.workspace] : undefined;

  scroll.append(
    disclosureSection("ws-meta", "Workspace", (body) => {
      body.append(
        kv("Name", state.workspace ? basename(state.workspace) : "None"),
        kv("Branch", state.git.current || "—"),
        kv("Theme", wsOverride ? `${getEffectiveThemePreset()} (Workspace)` : getEffectiveThemePreset()),
        kv("Glass", state.config.appearance.glassMode === "mica" ? "Mica" : "Acrylic"),
      );
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn-pill-sm";
      btn.style.marginTop = "4px";
      btn.textContent = "Appearance…";
      btn.onclick = cb.onOpenAppearance;
      body.append(btn);
    }),
    disclosureSection("ws-agent", "Agent Defaults", (body) => {
      body.append(
        kv("Provider", prov?.name ?? "None"),
        kv("Protocol", prov ? prov.kind.toUpperCase() : "—"),
        kv("Model", prov?.model || "Default"),
        kv("Running Threads", String(runningCount)),
        kv("Awaiting Input", String(waitingCount)),
      );
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn-pill-sm";
      btn.style.marginTop = "4px";
      btn.textContent = "Providers…";
      btn.onclick = cb.onOpenProviders;
      body.append(btn);
    }),
  );
}

function kv(k: string, v: string): HTMLElement {
  const row = document.createElement("div");
  row.className = "kv-row";
  const ke = document.createElement("span");
  ke.className = "k";
  ke.textContent = k;
  const ve = document.createElement("span");
  ve.className = "v";
  ve.textContent = v;
  ve.title = v;
  row.append(ke, ve);
  return row;
}

function middleTruncate(str: string, maxLen = 28): string {
  if (str.length <= maxLen) return str;
  const keepStart = Math.max(6, Math.floor((maxLen - 1) * 0.35));
  const keepEnd = Math.max(8, maxLen - 1 - keepStart);
  return `${str.slice(0, keepStart)}…${str.slice(-keepEnd)}`;
}

function kvCopyMiddle(k: string, fullValue: string): HTMLElement {
  const row = document.createElement("div");
  row.className = "kv-row";
  const ke = document.createElement("span");
  ke.className = "k";
  ke.textContent = k;
  const ve = document.createElement("button");
  ve.type = "button";
  ve.className = "v kv-copy-btn";
  const display = middleTruncate(fullValue, 28);
  ve.textContent = display;
  ve.title = `${fullValue} — Click to copy`;
  ve.onclick = () => {
    void navigator.clipboard?.writeText(fullValue);
    ve.textContent = "Copied";
    ve.classList.add("copied");
    window.setTimeout(() => {
      ve.textContent = display;
      ve.classList.remove("copied");
    }, 1100);
  };
  row.append(ke, ve);
  return row;
}

function escapeText(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
