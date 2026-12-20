import { fileIcon, icons, providerBrandIcon } from "../icons";
import { renderMarkdown } from "../markdown";
import {
  activeConversation,
  activeProvider,
  allDiagnostics,
  basename,
  notify,
  persistBookmarks,
  persistBreakpoints,
  relativePath,
  resolveWorkspacePath,
  state,
} from "../state";
import type { Conversation, DirEntryItem, NavigatorTab, TranscriptItem } from "../types";
import {
  formatModelButtonLabel,
  getEffortLevel,
  openEffortPopover,
  openModelPopover,
  type AgentCallbacks,
} from "./agent";
import { renderDiffCard } from "./diff_card";
import { showAnchoredMenu, showPopupMenu, type MenuEntry } from "./menu";

const DEFAULT_IGNORED_NAMES = new Set([
  "node_modules",
  "target",
  "dist",
  ".git",
  "graphify-out",
]);

export interface SidebarCallbacks {
  onOpenFolder: () => void;
  onToggleDir: (path: string) => void;
  onToggleShowIgnored: () => void;
  onOpenFile: (path: string, line?: number, col?: number, splitPane?: boolean) => void;
  onCreateFile: (parentDir: string) => void;
  onAddBookmarkForFile: (path: string) => void;
  onRunSearch: (query: string) => void;
  onRefreshGit: () => void;
  onOpenReview: () => void;
  onRunTests: () => void;
  onRunToggle: () => void;
  onStopTask: () => void;
  onNewConversation: () => void;
  onNewGroup: () => void;
  onOpenConversation: (id: string, splitPane: boolean) => void;
  onDeleteConversations: (ids: string[]) => void;
  onMoveConversationsToGroup: (ids: string[], group: string) => void;
  agent?: AgentCallbacks;
}

const NAV_TABS: { id: NavigatorTab; label: string; shortcut: string; icon: () => string }[] = [
  { id: "project", label: "Project Navigator", shortcut: "Ctrl+1", icon: icons.folder },
  { id: "source_control", label: "Source Control Navigator", shortcut: "Ctrl+2", icon: icons.gitBranch },
  { id: "bookmarks", label: "Bookmarks Navigator", shortcut: "Ctrl+3", icon: icons.bookmark },
  { id: "find", label: "Find Navigator", shortcut: "Ctrl+4", icon: icons.search },
  { id: "issues", label: "Issues Navigator", shortcut: "Ctrl+5", icon: icons.warning },
  { id: "tests", label: "Tests Navigator", shortcut: "Ctrl+6", icon: icons.tests },
  { id: "debug", label: "Debug Navigator", shortcut: "Ctrl+7", icon: icons.debugBug },
  { id: "breakpoints", label: "Breakpoints Navigator", shortcut: "Ctrl+8", icon: icons.breakpoint },
  { id: "reports", label: "Reports Navigator", shortcut: "Ctrl+9", icon: icons.reports },
];

export function renderSidebar(cb: SidebarCallbacks, topChrome?: HTMLElement): HTMLElement {
  const aside = document.createElement("aside");
  aside.className = "sidebar" + (state.sidebarOpen ? "" : " collapsed");

  if (topChrome) {
    aside.append(topChrome);
  }

  if (state.sidebarMode === "navigators") {
    renderNavigatorMode(aside, cb);
  } else {
    renderAssistantMode(aside, cb);
  }

  return aside;
}

function renderNavigatorMode(aside: HTMLElement, cb: SidebarCallbacks): void {
  const strip = document.createElement("div");
  strip.className = "nav-tab-strip";

  const issueCount = allDiagnostics().length;
  for (const t of NAV_TABS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "nav-tab-btn" + (state.navigatorTab === t.id ? " active" : "");
    btn.title = `${t.label} (${t.shortcut})`;
    btn.innerHTML = t.icon();
    if (t.id === "issues" && issueCount > 0) {
      const dot = document.createElement("span");
      dot.className = "nav-badge-dot";
      btn.append(dot);
    }
    btn.onclick = () => {
      state.navigatorTab = t.id;
      if (t.id === "source_control") cb.onRefreshGit();
      notify();
    };
    strip.append(btn);
  }
  aside.append(strip);

  const scroll = document.createElement("div");
  scroll.className = "sidebar-scroll";

  switch (state.navigatorTab) {
    case "project":
      renderProjectTree(scroll, cb);
      break;
    case "source_control":
      renderSourceControl(scroll, cb);
      break;
    case "bookmarks":
      renderBookmarks(scroll, cb);
      break;
    case "find":
      renderFindNavigator(aside, scroll, cb);
      break;
    case "issues":
      renderIssuesNavigator(scroll, cb);
      break;
    case "tests":
      renderTestsNavigator(scroll, cb);
      break;
    case "debug":
      renderDebugNavigator(scroll, cb);
      break;
    case "breakpoints":
      renderBreakpointsNavigator(scroll, cb);
      break;
    case "reports":
      renderReportsNavigator(scroll);
      break;
  }

  aside.append(scroll);
  aside.append(
    renderSidebarFooter(
      () => {
        if (!state.workspace) {
          cb.onOpenFolder();
          return;
        }
        const base =
          state.selectedPath && state.tree[state.selectedPath] ? state.selectedPath : state.workspace;
        cb.onCreateFile(base);
      },
      "Filter",
      state.navigatorTab === "project",
      cb.onToggleShowIgnored,
    ),
  );
}

function renderProjectTree(scroll: HTMLElement, cb: SidebarCallbacks): void {
  if (!state.workspace) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const msg = document.createElement("span");
    msg.style.color = "var(--fg-secondary)";
    msg.textContent = "No Workspace";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "quiet-link";
    btn.textContent = "Open Folder…";
    btn.onclick = cb.onOpenFolder;
    empty.append(msg, btn);
    scroll.append(empty);
    return;
  }

  const filter = state.sidebarFilter.trim().toLowerCase();
  const rootRow = document.createElement("div");
  rootRow.className = "tree-row" + (state.selectedPath === state.workspace ? " selected" : "");
  rootRow.style.paddingLeft = "6px";
  rootRow.innerHTML = `<span class="chevron">${icons.chevDown()}</span>${icons.folderOpen()}<span class="label root">${escapeText(basename(state.workspace))}</span>`;
  rootRow.onclick = () => {
    state.selectedPath = state.workspace;
    cb.onToggleDir(state.workspace!);
  };
  scroll.append(rootRow);

  const children = state.tree[state.workspace] ?? [];
  appendEntries(scroll, children, 1, filter, cb);
}

function appendEntries(
  container: HTMLElement,
  entries: DirEntryItem[],
  depth: number,
  filter: string,
  cb: SidebarCallbacks,
): void {
  for (const entry of entries) {
    if (!state.showIgnoredFiles && DEFAULT_IGNORED_NAMES.has(entry.name)) {
      continue;
    }
    const matchesFilter = filter === "" || entry.name.toLowerCase().includes(filter);
    const expanded = state.expandedDirs.has(entry.path);
    const subEntries = state.tree[entry.path] ?? [];

    if (entry.isDir) {
      const hasMatchingChild = filter !== "" && dirHasMatch(entry.path, filter);
      if (filter !== "" && !matchesFilter && !hasMatchingChild) continue;
    } else if (!matchesFilter) {
      continue;
    }

    const row = document.createElement("div");
    row.className = "tree-row" + (state.selectedPath === entry.path ? " selected" : "");
    row.style.paddingLeft = `${6 + depth * 13}px`;
    const chev = entry.isDir ? (expanded ? icons.chevDown() : icons.chevRight()) : "";
    const icon = entry.isDir ? (expanded ? icons.folderOpen() : icons.folder()) : fileIcon(entry.name);
    row.innerHTML = `<span class="chevron">${chev}</span>${icon}<span class="label">${escapeText(entry.name)}</span>`;
    row.title = entry.path;

    row.onclick = (e) => {
      state.selectedPath = entry.path;
      if (entry.isDir) {
        cb.onToggleDir(entry.path);
      } else {
        cb.onOpenFile(entry.path, undefined, undefined, e.altKey && e.shiftKey);
      }
    };

    row.oncontextmenu = (e) => {
      e.preventDefault();
      state.selectedPath = entry.path;
      if (entry.isDir) {
        showPopupMenu(
          [
            { label: "New File…", onClick: () => cb.onCreateFile(entry.path) },
            { label: "Copy Path", onClick: () => void navigator.clipboard?.writeText(entry.path) },
          ],
          e.clientX,
          e.clientY,
        );
      } else {
        showPopupMenu(
          [
            { label: "Open in New Tab", onClick: () => cb.onOpenFile(entry.path) },
            { label: "Open in Split Pane", onClick: () => cb.onOpenFile(entry.path, undefined, undefined, true) },
            { separator: true },
            { label: "Add Bookmark", onClick: () => cb.onAddBookmarkForFile(entry.path) },
            { label: "Copy Path", onClick: () => void navigator.clipboard?.writeText(entry.path) },
          ],
          e.clientX,
          e.clientY,
        );
      }
    };

    container.append(row);

    if (entry.isDir && expanded) {
      appendEntries(container, subEntries, depth + 1, filter, cb);
    }
  }
}

function dirHasMatch(path: string, filter: string): boolean {
  const entries = state.tree[path] ?? [];
  for (const e of entries) {
    if (!state.showIgnoredFiles && DEFAULT_IGNORED_NAMES.has(e.name)) continue;
    if (e.name.toLowerCase().includes(filter)) return true;
    if (e.isDir && dirHasMatch(e.path, filter)) return true;
  }
  return false;
}

function renderSourceControl(scroll: HTMLElement, cb: SidebarCallbacks): void {
  const head = document.createElement("div");
  head.className = "nav-section-head";
  const branchText = document.createElement("span");
  branchText.textContent = state.gitStatus.current || state.git.current || "No Repository";
  const revBtn = document.createElement("button");
  revBtn.type = "button";
  revBtn.className = "quiet-link";
  revBtn.textContent = "Review";
  revBtn.onclick = cb.onOpenReview;
  head.append(branchText, revBtn);
  scroll.append(head);

  const filter = state.sidebarFilter.trim().toLowerCase();
  const entries = state.gitStatus.entries.filter(
    (e) => !filter || e.path.toLowerCase().includes(filter),
  );
  if (entries.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = state.workspace ? "Working Tree Clean" : "No Workspace";
    scroll.append(empty);
    return;
  }

  for (const e of entries) {
    const row = document.createElement("div");
    row.className = "nav-list-row";
    const full = resolveWorkspacePath(state.workspace, e.path);
    row.innerHTML = `<div class="nav-list-top"><span class="nav-list-title">${escapeText(basename(e.path))}</span><span class="nav-status-tag ${e.status === "deleted" ? "err" : e.status === "added" || e.status === "untracked" ? "ok" : "warn"}">${e.status[0].toUpperCase()}</span></div><div class="nav-list-sub">${escapeText(e.path)}</div>`;
    row.onclick = () => cb.onOpenFile(full);
    scroll.append(row);
  }
}

function renderBookmarks(scroll: HTMLElement, cb: SidebarCallbacks): void {
  const head = document.createElement("div");
  head.className = "nav-section-head";
  head.innerHTML = `<span>Saved Bookmarks</span>`;
  const saveQ = document.createElement("button");
  saveQ.type = "button";
  saveQ.className = "quiet-link";
  saveQ.textContent = "Save Query";
  saveQ.onclick = () => {
    const q = state.findQuery.trim();
    if (!q) return;
    state.bookmarks.unshift({ id: crypto.randomUUID(), kind: "query", label: q, query: q });
    persistBookmarks();
    notify();
  };
  if (state.findQuery.trim()) head.append(saveQ);
  scroll.append(head);

  const filter = state.sidebarFilter.trim().toLowerCase();
  const list = state.bookmarks.filter((b) => !filter || b.label.toLowerCase().includes(filter));
  if (list.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "No Bookmarks";
    scroll.append(empty);
    return;
  }

  for (const bm of list) {
    const row = document.createElement("div");
    row.className = "nav-list-row";
    const sub = bm.kind === "line" && bm.path ? `${relativePath(state.workspace, bm.path)}:${bm.line ?? 1}` : "Saved Search";
    row.innerHTML = `<div class="nav-list-top"><span class="nav-list-title">${escapeText(bm.label)}</span></div><div class="nav-list-sub">${escapeText(sub)}</div>`;
    row.onclick = () => {
      if (bm.kind === "line" && bm.path) {
        cb.onOpenFile(bm.path, bm.line ?? 1, 1);
      } else if (bm.kind === "query" && bm.query) {
        state.navigatorTab = "find";
        state.findQuery = bm.query;
        cb.onRunSearch(bm.query);
      }
    };
    row.oncontextmenu = (e) => {
      e.preventDefault();
      showPopupMenu(
        [
          {
            label: "Remove Bookmark",
            danger: true,
            onClick: () => {
              state.bookmarks = state.bookmarks.filter((x) => x.id !== bm.id);
              persistBookmarks();
              notify();
            },
          },
        ],
        e.clientX,
        e.clientY,
      );
    };
    scroll.append(row);
  }
}

function renderFindNavigator(aside: HTMLElement, scroll: HTMLElement, cb: SidebarCallbacks): void {
  const box = document.createElement("div");
  box.className = "find-controls";

  const input = document.createElement("input");
  input.type = "text";
  input.className = "input-box";
  input.id = "find-navigator-input";
  input.placeholder = "Search Workspace…";
  input.value = state.findQuery;
  input.oninput = () => {
    state.findQuery = input.value;
  };
  input.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      cb.onRunSearch(input.value);
    }
  };

  const flags = document.createElement("div");
  flags.className = "find-flags";

  const regexBtn = document.createElement("button");
  regexBtn.type = "button";
  regexBtn.className = "flag-btn" + (state.findRegex ? " active" : "");
  regexBtn.textContent = ".*";
  regexBtn.title = "Regular Expression";
  regexBtn.onclick = () => {
    state.findRegex = !state.findRegex;
    notify();
  };

  const caseBtn = document.createElement("button");
  caseBtn.type = "button";
  caseBtn.className = "flag-btn" + (state.findCaseSensitive ? " active" : "");
  caseBtn.textContent = "Aa";
  caseBtn.title = "Match Case";
  caseBtn.onclick = () => {
    state.findCaseSensitive = !state.findCaseSensitive;
    notify();
  };

  const runBtn = document.createElement("button");
  runBtn.type = "button";
  runBtn.className = "btn-pill-sm";
  runBtn.style.marginLeft = "auto";
  runBtn.textContent = state.findSearching ? "Searching…" : "Find";
  runBtn.onclick = () => cb.onRunSearch(state.findQuery);

  flags.append(regexBtn, caseBtn, runBtn);
  box.append(input, flags);
  aside.append(box);

  if (state.findResults.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = state.findSearching
      ? "Searching…"
      : state.findQuery
        ? "No Matches"
        : "Enter Text or Regex";
    scroll.append(empty);
    return;
  }

  for (const m of state.findResults) {
    const row = document.createElement("div");
    row.className = "nav-list-row";
    row.innerHTML = `<div class="nav-list-top"><span class="nav-list-title">${escapeText(basename(m.path))}</span><span class="nav-status-tag">${m.line}:${m.col}</span></div><div class="nav-list-sub mono">${escapeText(m.text.trim())}</div>`;
    row.onclick = () => cb.onOpenFile(m.path, m.line, m.col);
    scroll.append(row);
  }
}

function renderIssuesNavigator(scroll: HTMLElement, cb: SidebarCallbacks): void {
  const diags = allDiagnostics();
  const filter = state.sidebarFilter.trim().toLowerCase();
  const filtered = diags.filter(
    (d) =>
      !filter ||
      d.message.toLowerCase().includes(filter) ||
      d.path.toLowerCase().includes(filter),
  );

  const head = document.createElement("div");
  head.className = "nav-section-head";
  head.textContent = state.diagnosticsEscalated ? "Issues (Run Check)" : "Predictive Issues";
  scroll.append(head);

  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "No Issues";
    scroll.append(empty);
    return;
  }

  for (const d of filtered) {
    const row = document.createElement("div");
    row.className = "nav-list-row";
    row.innerHTML = `<div class="nav-list-top"><span class="nav-list-title">${escapeText(d.message)}</span><span class="nav-status-tag ${d.severity === "error" ? "err" : "warn"}">${d.severity === "error" ? "ERR" : "WARN"}</span></div><div class="nav-list-sub">${escapeText(relativePath(state.workspace, d.path))}:${d.line}:${d.col}</div>`;
    row.onclick = () => cb.onOpenFile(d.path, d.line, d.col);
    scroll.append(row);
  }
}

function renderTestsNavigator(scroll: HTMLElement, cb: SidebarCallbacks): void {
  const head = document.createElement("div");
  head.className = "nav-section-head";
  const lbl = document.createElement("span");
  lbl.textContent = "Discovered Tests";
  const run = document.createElement("button");
  run.type = "button";
  run.className = "quiet-link";
  run.textContent = "Run Tests";
  run.onclick = cb.onRunTests;
  head.append(lbl, run);
  scroll.append(head);

  const filter = state.sidebarFilter.trim().toLowerCase();
  const files = state.testFiles.filter((f) => !filter || f.toLowerCase().includes(filter));
  if (files.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "No Test Files Found";
    scroll.append(empty);
    return;
  }
  for (const f of files) {
    const row = document.createElement("div");
    row.className = "nav-list-row";
    row.innerHTML = `<div class="nav-list-top"><span class="nav-list-title">${escapeText(basename(f))}</span></div><div class="nav-list-sub">${escapeText(relativePath(state.workspace, f))}</div>`;
    row.onclick = () => cb.onOpenFile(f);
    scroll.append(row);
  }
}

function renderDebugNavigator(scroll: HTMLElement, cb: SidebarCallbacks): void {
  const head = document.createElement("div");
  head.className = "nav-section-head";
  head.textContent = "Process State";
  scroll.append(head);

  const card = document.createElement("div");
  card.className = "nav-list-row";
  const statusText = state.taskRunning ? "Running" : state.taskExitCode === 0 ? "Succeeded" : state.taskExitCode !== null ? `Exited (${state.taskExitCode})` : "Idle";
  card.innerHTML = `<div class="nav-list-top"><span class="status-dot ${state.taskRunning ? "running" : state.taskExitCode && state.taskExitCode !== 0 ? "error" : ""}"></span><span class="nav-list-title">${escapeText(statusText)}</span></div><div class="nav-list-sub mono">${escapeText(state.config.runCommand)}</div>`;
  scroll.append(card);

  const actions = document.createElement("div");
  actions.style.padding = "6px 7px";
  actions.style.display = "flex";
  actions.style.gap = "6px";
  const runBtn = document.createElement("button");
  runBtn.type = "button";
  runBtn.className = "btn-pill-sm primary";
  runBtn.textContent = "Run";
  runBtn.disabled = !state.workspace || state.taskRunning;
  runBtn.onclick = cb.onRunToggle;
  const stopBtn = document.createElement("button");
  stopBtn.type = "button";
  stopBtn.className = "btn-pill-sm";
  stopBtn.textContent = "Stop";
  stopBtn.disabled = !state.taskRunning;
  stopBtn.onclick = cb.onStopTask;
  const showBtn = document.createElement("button");
  showBtn.type = "button";
  showBtn.className = "btn-pill-sm";
  showBtn.textContent = "Console";
  showBtn.onclick = () => {
    state.debugOpen = true;
    notify();
  };
  actions.append(runBtn, stopBtn, showBtn);
  scroll.append(actions);
}

function renderBreakpointsNavigator(scroll: HTMLElement, cb: SidebarCallbacks): void {
  const head = document.createElement("div");
  head.className = "nav-section-head";
  head.textContent = `Breakpoints (${state.breakpoints.length})`;
  scroll.append(head);

  if (state.breakpoints.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "Click the Editor Gutter to Add a Breakpoint";
    scroll.append(empty);
    return;
  }

  for (const bp of state.breakpoints) {
    const row = document.createElement("div");
    row.className = "nav-list-row";
    const top = document.createElement("div");
    top.className = "nav-list-top";

    const chk = document.createElement("input");
    chk.type = "checkbox";
    chk.checked = bp.enabled;
    chk.onclick = (e) => {
      e.stopPropagation();
      bp.enabled = chk.checked;
      persistBreakpoints();
      notify();
    };

    const title = document.createElement("span");
    title.className = "nav-list-title";
    title.textContent = `${basename(bp.path)}:${bp.line}`;
    top.append(chk, title);

    const sub = document.createElement("div");
    sub.className = "nav-list-sub";
    sub.textContent = relativePath(state.workspace, bp.path);

    row.append(top, sub);
    row.onclick = () => cb.onOpenFile(bp.path, bp.line, 1);
    row.oncontextmenu = (e) => {
      e.preventDefault();
      showPopupMenu(
        [
          {
            label: "Remove Breakpoint",
            danger: true,
            onClick: () => {
              state.breakpoints = state.breakpoints.filter((x) => x.id !== bp.id);
              persistBreakpoints();
              notify();
            },
          },
        ],
        e.clientX,
        e.clientY,
      );
    };
    scroll.append(row);
  }
}

function renderReportsNavigator(scroll: HTMLElement): void {
  const head = document.createElement("div");
  head.className = "nav-section-head";
  head.textContent = "Build & Command Logs";
  scroll.append(head);

  if (state.reports.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "No Reports Yet";
    scroll.append(empty);
    return;
  }

  for (const r of state.reports) {
    const row = document.createElement("div");
    row.className = "nav-list-row" + (state.selectedReportId === r.id ? " selected" : "");
    const tagCls = r.status === "succeeded" ? "ok" : r.status === "failed" ? "err" : "warn";
    const dur = r.finishedAt ? `${((r.finishedAt - r.startedAt) / 1000).toFixed(1)}s` : "Running";
    row.innerHTML = `<div class="nav-list-top"><span class="nav-list-title mono">${escapeText(r.command)}</span><span class="nav-status-tag ${tagCls}">${r.status === "succeeded" ? "OK" : r.status === "failed" ? "FAIL" : "RUN"}</span></div><div class="nav-list-sub">${formatTime(r.startedAt)} · ${dur}</div>`;
    row.onclick = () => {
      state.selectedReportId = r.id;
      state.terminalLines = [...r.output];
      state.debugOpen = true;
      notify();
    };
    scroll.append(row);
  }
}

function renderAssistantMode(aside: HTMLElement, cb: SidebarCallbacks): void {
  const conv = activeConversation();
  const provider =
    state.config.providers.find((p) => p.id === conv.providerId) ?? activeProvider();
  const providerName = provider?.name ?? "Agent";
  const isBusy = conv.status === "streaming" || conv.status === "connecting";

  // Top sub-header matching Xcode 27: [newChat ⌄]   [Title ⌄]   [history]
  const head = document.createElement("div");
  head.className = "sb-agent-head";

  const leftAct = document.createElement("div");
  leftAct.className = "sb-agent-head-left";

  const newBtn = document.createElement("button");
  newBtn.type = "button";
  newBtn.className = "sb-agent-icon-btn";
  newBtn.title = "New Conversation";
  newBtn.innerHTML = icons.newChat();
  newBtn.onclick = cb.onNewConversation;

  const provMenuBtn = document.createElement("button");
  provMenuBtn.type = "button";
  provMenuBtn.className = "sb-agent-chev-btn";
  provMenuBtn.title = `Switch Provider (${providerName})`;
  provMenuBtn.innerHTML = icons.chevDown();
  provMenuBtn.onclick = (e) => {
    e.stopPropagation();
    const entries: MenuEntry[] = state.config.providers.map((p) => ({
      label: p.name,
      icon: providerBrandIcon(`${p.name} ${p.model} ${p.baseUrl} ${p.command}`, 13),
      checked: p.id === (provider?.id ?? ""),
      onClick: () => cb.agent?.onSwitchProvider(conv.id, p.id),
    }));
    entries.push({ separator: true }, { label: "Manage Providers…", onClick: () => cb.agent?.onManageProviders() });
    showAnchoredMenu(provMenuBtn, entries, { title: "Provider" });
  };

  leftAct.append(newBtn, provMenuBtn);

  const titleBtn = document.createElement("button");
  titleBtn.type = "button";
  titleBtn.className = "sb-agent-title-btn";
  titleBtn.title = "Switch Conversation";
  titleBtn.innerHTML = `<span class="sb-agent-title-text">${escapeText(conv.title || "New Conversation")}</span>${icons.chevDown()}`;
  titleBtn.onclick = (e) => {
    e.stopPropagation();
    const visible = state.conversations.filter((c) => state.showArchivedConversations || !c.archived);
    const entries: MenuEntry[] = visible.map((c) => ({
      label: c.title || "New Conversation",
      checked: c.id === conv.id,
      onClick: () => {
        state.activeConversationId = c.id;
        c.unread = false;
        notify();
      },
    }));
    entries.push(
      { separator: true },
      { label: "New Conversation", onClick: cb.onNewConversation },
      {
        label: "Rename…",
        onClick: () => {
          const next = window.prompt("Rename conversation:", conv.title);
          if (next?.trim()) {
            conv.title = next.trim();
            notify();
          }
        },
      },
      {
        label: "Delete Conversation",
        danger: true,
        onClick: () => cb.onDeleteConversations([conv.id]),
      },
    );
    showAnchoredMenu(titleBtn, entries, { title: "Conversations", minWidth: 230 });
  };

  const histBtn = document.createElement("button");
  histBtn.type = "button";
  histBtn.className = "sb-agent-icon-btn";
  histBtn.title = "Conversation History";
  histBtn.innerHTML = icons.clock();
  histBtn.onclick = (e) => {
    e.stopPropagation();
    const all = state.conversations;
    const entries: MenuEntry[] = all.map((c) => ({
      label: `${c.title || "New Conversation"} · ${formatTime(c.createdAt)}`,
      checked: c.id === conv.id,
      onClick: () => {
        state.activeConversationId = c.id;
        c.unread = false;
        notify();
      },
    }));
    entries.push(
      { separator: true },
      {
        label: state.showArchivedConversations ? "Hide Archived" : "Show Archived",
        checked: state.showArchivedConversations,
        onClick: () => {
          state.showArchivedConversations = !state.showArchivedConversations;
          notify();
        },
      },
    );
    showAnchoredMenu(histBtn, entries, { title: "History", alignRight: true, minWidth: 240 });
  };

  head.append(leftAct, titleBtn, histBtn);
  aside.append(head);

  // Transcript area (matches Xcode 27 empty & active states)
  const scroll = document.createElement("div");
  scroll.className = "sb-agent-transcript";
  scroll.id = `agent-transcript-${conv.id}`;

  if (conv.items.length === 0) {
    const empty = document.createElement("div");
    empty.className = "sb-agent-empty";
    empty.innerHTML = `<div class="sb-agent-empty-title">New Conversation</div><div class="sb-agent-empty-sub">with ${escapeText(providerName)}</div>`;
    scroll.append(empty);
  } else {
    for (const item of conv.items) {
      scroll.append(renderSidebarTranscriptItem(conv, item, cb));
    }
  }

  aside.append(scroll);
  requestAnimationFrame(() => {
    scroll.scrollTop = scroll.scrollHeight;
  });

  // Bottom iridescent pill composer
  const wrap = document.createElement("div");
  wrap.className = "sb-agent-composer-wrap";

  const row = document.createElement("div");
  row.className = "sb-agent-composer-row";

  const pill = document.createElement("div");
  pill.className = "sb-agent-composer-pill" + (isBusy ? " responding" : "");

  const ta = document.createElement("textarea");
  ta.id = `sb-agent-composer-${conv.id}`;
  ta.rows = 1;
  ta.placeholder = isBusy ? "Responding…" : `Message ${providerName}`;
  ta.oninput = () => {
    ta.style.height = "auto";
    ta.style.height = `${Math.min(96, ta.scrollHeight)}px`;
  };
  ta.onkeydown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      const text = ta.value.trim();
      if (!text || !cb.agent) return;
      ta.value = "";
      ta.style.height = "auto";
      cb.agent.onSend(conv.id, text);
    }
  };
  pill.append(ta);
  row.append(pill);

  if (isBusy) {
    const stopBtn = document.createElement("button");
    stopBtn.type = "button";
    stopBtn.className = "sb-agent-stop-btn";
    stopBtn.title = "Stop Generating";
    stopBtn.innerHTML = icons.stop();
    stopBtn.onclick = () => cb.agent?.onStop(conv.id);
    row.append(stopBtn);
  }

  const meta = document.createElement("div");
  meta.className = "sb-agent-composer-meta";

  const modelPick = document.createElement("button");
  modelPick.type = "button";
  modelPick.className = "sb-agent-meta-btn sb-agent-model-btn";
  const modelLabel = provider?.model
    ? formatModelButtonLabel(provider.model)
    : provider?.kind === "acp"
      ? provider.command || "Default"
      : "Select Model";
  modelPick.title = provider?.model ? `Model: ${provider.model}` : "Select Model";
  modelPick.innerHTML = `${providerBrandIcon(provider?.model || providerName, 13)}<span class="sb-agent-meta-label">${escapeText(modelLabel)}</span>${icons.chevDown()}`;
  modelPick.onclick = (e) => {
    e.stopPropagation();
    openModelPopover(modelPick, provider, true);
  };

  const effortPick = document.createElement("button");
  effortPick.type = "button";
  effortPick.className = "sb-agent-meta-btn sb-agent-effort-btn";
  effortPick.title = "Reasoning Effort";
  effortPick.innerHTML = `${icons.gauge()}<span class="sb-agent-meta-label">${escapeText(getEffortLevel(provider))}</span>${icons.chevDown()}`;
  effortPick.onclick = (e) => {
    e.stopPropagation();
    openEffortPopover(effortPick, provider, true);
  };

  meta.append(modelPick, effortPick);

  wrap.append(row, meta);
  aside.append(wrap);
}

function renderSidebarTranscriptItem(
  conv: Conversation,
  item: TranscriptItem,
  cb: SidebarCallbacks,
): HTMLElement {
  const wrap = document.createElement("div");
  wrap.dataset.itemId = item.id;

  if (item.kind === "user") {
    wrap.className = "sb-msg-user";
    wrap.textContent = item.text ?? "";
    return wrap;
  }

  if (item.kind === "assistant") {
    wrap.className = "sb-msg-assistant md";
    if (item.thought) {
      const th = document.createElement("div");
      th.className = "sb-msg-thought";
      th.textContent = item.thought;
      wrap.append(th);
    }
    const body = document.createElement("div");
    body.className = "md-stream";
    body.innerHTML = renderMarkdown(item.text || "");
    wrap.append(body);
    return wrap;
  }

  if (item.kind === "tool") {
    wrap.className = "sb-tool-pill";
    const head = document.createElement("button");
    head.type = "button";
    head.className = "sb-tool-pill-head";
    const label = item.title || "Tool Call";
    const badge = item.status ? `<span class="sb-tool-badge">${escapeText(item.status)}</span>` : "";
    head.innerHTML = `${icons.code()}<span class="sb-tool-title">${escapeText(label)}</span>${badge}`;
    const body = document.createElement("pre");
    body.className = "sb-tool-body hidden";
    body.textContent = item.detail || item.text || "";
    head.onclick = () => {
      if (item.detail || item.text) body.classList.toggle("hidden");
    };
    wrap.append(head, body);
    return wrap;
  }

  if (item.kind === "diff" && cb.agent) {
    wrap.append(renderDiffCard(item, cb.agent.diff));
    return wrap;
  }

  if (item.kind === "permission" && cb.agent) {
    wrap.className = "card";
    const t = document.createElement("div");
    t.className = "card-head";
    t.textContent = item.title || "Permission Request";
    const acts = document.createElement("div");
    acts.className = "card-actions";
    const opts = item.options?.length
      ? item.options
      : [
          { id: "allow", label: "Allow", kind: "allow" },
          { id: "deny", label: "Deny", kind: "reject" },
        ];
    for (const o of opts) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn-pill-sm" + (o.kind.includes("allow") ? " primary" : "");
      btn.textContent = o.label;
      btn.disabled = Boolean(item.resolvedLabel);
      btn.onclick = () => cb.agent?.onPermission(conv.id, item, o.id, o.label);
      acts.append(btn);
    }
    wrap.append(t, acts);
    return wrap;
  }

  if (item.kind === "error") {
    wrap.className = "card card-error";
    wrap.textContent = item.text || item.title || "Error";
    return wrap;
  }

  wrap.className = "sb-tool-pill";
  wrap.textContent = item.title || item.text || "";
  return wrap;
}

function renderSidebarFooter(
  onAdd: () => void,
  placeholder: string,
  showIgnoreToggle: boolean,
  onToggleSecondary: () => void,
  isArchiveToggle = false,
): HTMLElement {
  const foot = document.createElement("div");
  foot.className = "sidebar-footer";

  const add = document.createElement("button");
  add.type = "button";
  add.className = "sidebar-add-btn";
  add.title = "New";
  add.innerHTML = icons.plus();
  add.onclick = onAdd;

  const pill = document.createElement("div");
  pill.className = "filter-pill";
  pill.innerHTML = icons.search();

  const input = document.createElement("input");
  input.type = "text";
  input.id = "sidebar-filter-input";
  input.placeholder = placeholder;
  input.value = state.sidebarFilter;
  input.oninput = () => {
    state.sidebarFilter = input.value;
    const pos = input.selectionStart ?? input.value.length;
    notify();
    const next = document.getElementById("sidebar-filter-input") as HTMLInputElement | null;
    if (next) {
      next.focus();
      next.setSelectionRange(pos, pos);
    }
  };
  pill.append(input);

  if (showIgnoreToggle) {
    const ign = document.createElement("button");
    ign.type = "button";
    ign.className = "filter-pill-icon-btn" + (state.showIgnoredFiles ? " active" : "");
    ign.title = state.showIgnoredFiles ? "Hide Ignored Files" : "Show Ignored Files";
    ign.innerHTML = state.showIgnoredFiles ? icons.eye() : icons.eyeOff();
    ign.onclick = onToggleSecondary;
    pill.append(ign);
  } else if (isArchiveToggle) {
    const arch = document.createElement("button");
    arch.type = "button";
    arch.className = "filter-pill-icon-btn" + (state.showArchivedConversations ? " active" : "");
    arch.title = state.showArchivedConversations ? "Hide Archived" : "Show Archived";
    arch.innerHTML = icons.archive();
    arch.onclick = onToggleSecondary;
    pill.append(arch);
  }

  foot.append(add, pill);

  return foot;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function escapeText(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
