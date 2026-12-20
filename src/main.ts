import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";

import { extractFileBlocks } from "./diff";
import { CodeEditor } from "./editor";
import { fileIcon, icons } from "./icons";
import { api } from "./ipc";
import {
  activeConversation,
  activeFileBuffer,
  activePane,
  activeTab,
  applyAppearanceVars,
  basename,
  closePane,
  closeTabInPane,
  createConversation,
  cycleTabInActivePane,
  defaultIndentForPath,
  detectLineEnding,
  getAllPaneIds,
  joinPath,
  normalizeConfig,
  notify,
  openTabInPane,
  parseBuildDiagnostics,
  persistBookmarks,
  persistBreakpoints,
  resolveWorkspacePath,
  splitPaneWithNode,
  state,
  subscribe,
  togglePinTab,
} from "./state";
import type {
  AgentEvent,
  Conversation,
  DiagnosticItem,
  EditorMode,
  EditorPaneState,
  InspectorTab,
  NavigatorTab,
  ReportItem,
  SearchMatch,
  SplitNode,
  TerminalEvent,
  TranscriptItem,
} from "./types";
import {
  closeAnyPopover,
  patchStreamingAssistantItem,
  refreshSlashMenu,
  type AgentCallbacks,
} from "./ui/agent";
import { renderDiffCard, type DiffCallbacks } from "./ui/diff_card";
import { renderInspector } from "./ui/inspector";
import { closeActiveMenu } from "./ui/menu";
import {
  openAppearanceModal,
  openCustomizeToolbarModal,
  openProvidersModal,
} from "./ui/modals";
import { renderSidebar } from "./ui/sidebar";
import { renderStatusBar } from "./ui/statusbar";
import { closeJumpPopup, renderJumpBar, renderTabBar, type TabsCallbacks } from "./ui/tabs";
import { appendDebugLine, renderDebugArea, type DebugAreaCallbacks } from "./ui/terminal";
import {
  renderSidebarTopChrome,
  renderToolbar,
  type ToolbarActions,
} from "./ui/toolbar";

const root = document.getElementById("app")!;
const paneEditors = new Map<string, { host: HTMLElement; editor: CodeEditor }>();
const liveDiagsByPath = new Map<string, DiagnosticItem[]>();
let activeAssistantMsgId: Record<string, string> = {};
let pendingPlanPromptConv = new Set<string>();
let shellStartedFor: string | null = null;
let activeReport: ReportItem | null = null;

function getOrCreatePaneEditor(paneId: string): { host: HTMLElement; editor: CodeEditor } {
  const existing = paneEditors.get(paneId);
  if (existing) return existing;

  const host = document.createElement("div");
  host.className = "cm-host";

  const editor = new CodeEditor(host, {
    onChange: (path, content) => {
      const buf = state.fileBuffers[path];
      if (!buf) return;
      buf.content = content;
      const dirtyNow = content !== buf.savedContent;
      if (buf.dirty !== dirtyNow) {
        buf.dirty = dirtyNow;
        refreshTabBarsOnly();
      }
      for (const [otherId, rec] of paneEditors.entries()) {
        if (otherId !== paneId && rec.editor.getPath() === path) {
          rec.editor.replaceContent(path, content);
        }
      }
    },
    onSave: () => void saveActiveFile(),
    onCursor: (line, col, sel) => {
      state.cursor = { line, col };
      state.selectionInfo = sel;
      const sb = document.querySelector(".statusbar");
      if (sb) sb.replaceWith(renderStatusBar(statusBarCallbacks));
    },
    onDiagnostics: (path, items) => {
      liveDiagsByPath.set(path, items);
      const merged: DiagnosticItem[] = [];
      for (const list of liveDiagsByPath.values()) merged.push(...list);
      const prevLen = state.liveDiagnostics.length;
      state.liveDiagnostics = merged;
      if (prevLen !== merged.length) {
        queueMicrotask(() => {
          const tb = document.querySelector(".toolbar");
          if (tb) tb.replaceWith(renderToolbar(toolbarActions));
        });
      }
    },
    onToggleBreakpoint: (path, line) => toggleBreakpoint(path, line),
  });

  editor.setQuietDiagnostics(state.config.appearance.quietDiagnostics);
  editor.setLineWrapping(state.config.appearance.lineWrapping);
  editor.setEscalatedDiagnostics(state.diagnosticsEscalated, state.buildDiagnostics);

  const rec = { host, editor };
  paneEditors.set(paneId, rec);
  return rec;
}

function syncAllEditorsConfig(): void {
  for (const { editor } of paneEditors.values()) {
    editor.setQuietDiagnostics(state.config.appearance.quietDiagnostics);
    editor.setLineWrapping(state.config.appearance.lineWrapping);
    editor.setEscalatedDiagnostics(state.diagnosticsEscalated, state.buildDiagnostics);
    editor.refreshMeasure();
  }
}

function syncAllBreakpoints(): void {
  for (const { editor } of paneEditors.values()) {
    const path = editor.getPath();
    if (!path) continue;
    editor.setBreakpoints(
      state.breakpoints
        .filter((b) => b.path === path)
        .map((b) => ({ line: b.line, enabled: b.enabled })),
    );
  }
}

function toggleBreakpoint(path: string, line: number): void {
  const idx = state.breakpoints.findIndex((b) => b.path === path && b.line === line);
  if (idx >= 0) {
    state.breakpoints.splice(idx, 1);
  } else {
    state.breakpoints.push({ id: crypto.randomUUID(), path, line, enabled: true });
  }
  persistBreakpoints();
  syncAllBreakpoints();
  notify();
}

const debugCallbacks: DebugAreaCallbacks = {
  onJumpToLocation: (path, line, col) => void openFile(path, { line, col }),
};

const statusBarCallbacks = {
  onToggleDebug: () => void toggleDebugArea(),
  onCheckoutBranch: (branch: string) => void checkoutBranch(branch),
};

const diffCallbacks: DiffCallbacks = {
  onAccept: (item) => void acceptDiff(item),
  onReject: (item) => void rejectDiff(item),
  onOpenFile: (path) => void openFile(path),
  onComment: (item, comment, target) => {
    const conv = activeConversation();
    const ref = target || basename(item.path || "file");
    void sendAgentPrompt(conv.id, `Review comment on \`${item.path ?? "file"}\` (${ref}): ${comment}`);
  },
};

const agentCallbacks: AgentCallbacks = {
  onSend: (convId, prompt) => void sendAgentPrompt(convId, prompt),
  onStop: (convId) => void stopAgent(convId),
  onSwitchProvider: (convId, providerId) => void switchProvider(convId, providerId),
  onManageProviders: () => openProvidersModal(),
  onRequestCommands: (convId) => void requestProviderCommands(convId),
  onPermission: (convId, item, optionId, label) => void answerPermission(convId, item, optionId, label),
  onSavePlan: (convId) => void savePlanArtifact(convId),
  onImplementPlan: (convId, approved) => void handlePlanDecision(convId, approved),
  onJumpToConversation: (convId, split) => openConversation(convId, split),
  diff: diffCallbacks,
};

const toolbarActions: ToolbarActions = {
  onRunToggle: () => void runProjectTask(),
  onStopTask: () => void stopProjectTask(),
  onNewConversation: () => createAndOpenConversation(false),
  onJumpToWaitingConversation: () => jumpToNextWaitingConversation(),
  onOpenFolder: () => void pickAndLoadWorkspace(),
  onOpenCustomize: () => openCustomizeToolbarModal(),
  onOpenAppearance: () =>
    openAppearanceModal(
      () => {
        syncAllEditorsConfig();
        notify();
      },
      () => syncAllEditorsConfig(),
    ),
  onOpenProviders: () => openProvidersModal(),
  onHistoryBack: () => {
    if (state.navIndex <= 0) return;
    state.navIndex--;
    const target = state.navHistory[state.navIndex];
    if (target) void openFile(target, { recordHistory: false });
  },
  onHistoryForward: () => {
    if (state.navIndex >= state.navHistory.length - 1) return;
    state.navIndex++;
    const target = state.navHistory[state.navIndex];
    if (target) void openFile(target, { recordHistory: false });
  },
  onSetEditorMode: (mode) => void setEditorMode(mode),
  onSetWorkspaceTheme: (presetId) => void setWorkspaceTheme(presetId),
  onToggleLineWrap: () => void toggleEditorOption("lineWrapping"),
  onToggleQuietDiagnostics: () => void toggleEditorOption("quietDiagnostics"),
  onToggleLigatures: () => void toggleEditorOption("ligatures"),
};

const tabsCallbacks: TabsCallbacks = {
  onSelectTab: (paneId, tabId) => {
    const pane = state.panes[paneId];
    if (!pane) return;
    pane.activeTabId = tabId;
    state.activePaneId = paneId;
    const t = pane.tabs.find((x) => x.id === tabId);
    if (t?.kind === "conversation") {
      state.activeConversationId = t.conversationId;
      const conv = state.conversations.find((c) => c.id === t.conversationId);
      if (conv) conv.unread = false;
    } else if (t?.kind === "file") {
      state.selectedPath = t.path;
      if (state.inspectorTab === "history") void loadFileHistory(t.path);
    }
    state.editorMode = state.editorMode === "review" ? "canvas" : state.editorMode;
    notify();
  },
  onCloseTab: (paneId, tabId) => {
    closeTabInPane(paneId, tabId);
    cleanupOrphanEditors();
    notify();
  },
  onCloseOtherTabs: (paneId, tabId) => {
    const pane = state.panes[paneId];
    if (!pane) return;
    pane.tabs = pane.tabs.filter((t) => t.id === tabId || t.pinned);
    pane.activeTabId = tabId;
    notify();
  },
  onPinTab: (paneId, tabId) => {
    togglePinTab(paneId, tabId);
    notify();
  },
  onSplitPane: (paneId, direction) => {
    const src = state.panes[paneId];
    const current = src?.tabs.find((t) => t.id === src.activeTabId);
    const clonedTab = current
      ? { ...current, id: `tab-${crypto.randomUUID().slice(0, 8)}`, pinned: false }
      : undefined;
    splitPaneWithNode(paneId, direction, clonedTab);
    notify();
  },
  onClosePane: (paneId) => {
    closePane(paneId);
    cleanupOrphanEditors();
    notify();
  },
  onReorderTab: (paneId, fromId, toId) => {
    const pane = state.panes[paneId];
    if (!pane) return;
    const fi = pane.tabs.findIndex((t) => t.id === fromId);
    const ti = pane.tabs.findIndex((t) => t.id === toId);
    if (fi < 0 || ti < 0) return;
    const [moved] = pane.tabs.splice(fi, 1);
    pane.tabs.splice(ti, 0, moved);
    notify();
  },
  onOpenFileFromJump: (paneId, path) => void openFile(path, { paneId }),
  onJumpToSymbol: (paneId, line) => {
    const rec = paneEditors.get(paneId);
    rec?.editor.revealLine(line, 1);
  },
};

function cleanupOrphanEditors(): void {
  const valid = new Set(getAllPaneIds());
  for (const [id, rec] of paneEditors.entries()) {
    if (!valid.has(id)) {
      rec.editor.destroy();
      paneEditors.delete(id);
    }
  }
}

function renderShell(): void {
  const activeEl = document.activeElement as HTMLElement | null;
  const prevComposerId = activeEl?.id?.startsWith("agent-composer-") ? activeEl.id : null;
  const prevComposerPos =
    prevComposerId && activeEl instanceof HTMLTextAreaElement ? activeEl.selectionStart : null;
  const prevEditorFocus = activeEl?.closest(".cm-editor") !== null;

  for (const { host } of paneEditors.values()) {
    if (host.parentElement && root.contains(host)) {
      host.parentElement.removeChild(host);
    }
  }

  const shell = document.createElement("div");
  shell.className = "shell";

  const sidebar = renderSidebar(
    {
      onOpenFolder: () => void pickAndLoadWorkspace(),
      onToggleDir: (path) => void toggleDir(path),
      onToggleShowIgnored: () => void toggleShowIgnored(),
      onOpenFile: (path, line, col, split) => void openFile(path, { line, col, split }),
      onCreateFile: (dir) => void createNewFile(dir),
      onAddBookmarkForFile: (path) => {
        state.bookmarks.unshift({
          id: crypto.randomUUID(),
          kind: "line",
          label: `${basename(path)}:${state.cursor.line}`,
          path,
          line: state.cursor.line,
        });
        persistBookmarks();
        state.sidebarOpen = true;
        state.sidebarMode = "navigators";
        state.navigatorTab = "bookmarks";
        notify();
      },
      onRunSearch: (q) => void runWorkspaceSearch(q),
      onRefreshGit: () => {
        if (state.workspace) void refreshGit(state.workspace);
      },
      onOpenReview: () => void setEditorMode("review"),
      onRunTests: () => void runProjectTask("npm test"),
      onRunToggle: () => void runProjectTask(),
      onStopTask: () => void stopProjectTask(),
      onNewConversation: () => createAndOpenConversation(false),
      onNewGroup: () => createNewGroup(),
      onOpenConversation: (id, split) => openConversation(id, split),
      onDeleteConversations: (ids) => deleteConversations(ids),
      onMoveConversationsToGroup: (ids, group) => {
        for (const id of ids) {
          const c = state.conversations.find((x) => x.id === id);
          if (c) {
            c.group = group;
            c.archived = false;
          }
        }
        notify();
      },
      agent: agentCallbacks,
    },
    state.sidebarOpen ? renderSidebarTopChrome(toolbarActions) : undefined,
  );

  const leftResize = makeColResizer("sidebar");

  const mainSplit = document.createElement("div");
  mainSplit.className = "main-split";

  const centerCol = document.createElement("div");
  centerCol.className = "center-col";

  const workspaceArea = document.createElement("div");
  workspaceArea.className = "editor-workspace";
  if (state.editorMode === "review") {
    workspaceArea.append(renderReviewPane());
  } else {
    workspaceArea.append(renderSplitNode(state.splitRoot));
  }

  centerCol.append(workspaceArea);
  centerCol.append(makeDebugResizer());
  centerCol.append(renderDebugArea(debugCallbacks));

  const rightResize = makeColResizer("inspector");
  const inspector = renderInspector({
    onChangeIndentWidth: (path, width) => {
      const buf = state.fileBuffers[path];
      if (!buf) return;
      buf.indentWidth = width;
      for (const { editor } of paneEditors.values()) {
        if (editor.getPath() === path) editor.setIndentWidth(width);
      }
      notify();
    },
    onLoadFileHistory: (path) => void loadFileHistory(path),
    onOpenAppearance: () => toolbarActions.onOpenAppearance(),
    onOpenProviders: () => openProvidersModal(),
    onGetWordAtCursor: () => {
      const rec = paneEditors.get(state.activePaneId);
      return rec ? rec.editor.getWordAtCursor() : "";
    },
  });

  const sidebarWell = document.createElement("div");
  sidebarWell.className = "sidebar-well" + (state.sidebarOpen ? "" : " collapsed");
  const sidebarCutout = document.createElement("div");
  sidebarCutout.className = "sidebar-cutout";
  sidebarWell.append(sidebarCutout, sidebar);

  const rightShell = document.createElement("div");
  rightShell.className = "shell-main-col";

  mainSplit.append(centerCol, rightResize, inspector);
  rightShell.append(renderToolbar(toolbarActions), mainSplit, renderStatusBar(statusBarCallbacks));
  shell.append(sidebarWell, leftResize, rightShell);

  root.innerHTML = "";
  root.append(shell);

  if (prevEditorFocus) {
    paneEditors.get(state.activePaneId)?.editor.focus();
  } else if (prevComposerId) {
    const next = document.getElementById(prevComposerId) as HTMLTextAreaElement | null;
    if (next) {
      next.focus();
      if (prevComposerPos !== null) next.setSelectionRange(prevComposerPos, prevComposerPos);
    }
  }
}

function renderSplitNode(node: SplitNode): HTMLElement {
  if (node.type === "pane") {
    return renderPaneShell(state.panes[node.paneId] ?? activePane());
  }

  const wrap = document.createElement("div");
  wrap.className = `split-container ${node.direction}`;

  const firstEl = renderSplitNode(node.first);
  firstEl.style.flex = `${node.ratio} 1 0%`;

  const divider = document.createElement("div");
  divider.className = `split-divider ${node.direction}`;

  const secondEl = renderSplitNode(node.second);
  secondEl.style.flex = `${1 - node.ratio} 1 0%`;

  divider.onmousedown = (e) => {
    e.preventDefault();
    const isH = node.direction === "horizontal";
    const startPos = isH ? e.clientX : e.clientY;
    const rect = wrap.getBoundingClientRect();
    const total = Math.max(100, isH ? rect.width : rect.height);
    const startRatio = node.ratio;
    const onMove = (ev: MouseEvent) => {
      const cur = isH ? ev.clientX : ev.clientY;
      const next = Math.max(0.2, Math.min(0.8, startRatio + (cur - startPos) / total));
      node.ratio = next;
      firstEl.style.flex = `${next} 1 0%`;
      secondEl.style.flex = `${1 - next} 1 0%`;
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      syncAllEditorsConfig();
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  wrap.append(firstEl, divider, secondEl);
  return wrap;
}

function renderPaneShell(pane: EditorPaneState): HTMLElement {
  const el = document.createElement("div");
  el.className = "pane-shell" + (pane.id === state.activePaneId ? " pane-focused" : "");
  el.onmousedown = () => {
    if (state.activePaneId !== pane.id) {
      state.activePaneId = pane.id;
      const tab = pane.tabs.find((t) => t.id === pane.activeTabId);
      if (tab?.kind === "conversation") state.activeConversationId = tab.conversationId;
    }
  };

  const canClosePane = getAllPaneIds().length > 1;
  el.append(renderTabBar(pane, tabsCallbacks, canClosePane));

  const tab = pane.tabs.find((t) => t.id === pane.activeTabId) ?? null;
  if (tab && tab.kind === "file") {
    const jb = renderJumpBar(pane, tab, tabsCallbacks);
    if (jb) el.append(jb);
  }

  const body = document.createElement("div");
  body.className = "editor-pane-body";

  if (!tab) {
    if (state.lastError && pane.id === state.activePaneId) {
      const errBox = document.createElement("div");
      errBox.className = "editor-error";
      errBox.innerHTML = `<div class="editor-error-title">Unable to Open File</div><div class="editor-error-path">${escapeText(state.lastError.path)}</div><div class="editor-error-msg">${escapeText(state.lastError.message)}</div>`;
      body.append(errBox);
    } else {
      body.append(renderNoEditor());
    }
  } else if (tab.kind === "file") {
    const buf = state.fileBuffers[tab.path];
    if (buf) {
      const { host, editor } = getOrCreatePaneEditor(pane.id);
      if (editor.getPath() !== buf.path) {
        const bps = state.breakpoints
          .filter((b) => b.path === buf.path)
          .map((b) => ({ line: b.line, enabled: b.enabled }));
        editor.open(buf.path, buf.content, buf.indentWidth, bps);
      }
      body.append(host);
      requestAnimationFrame(() => editor.refreshMeasure());
    } else {
      body.append(renderNoEditor());
    }
  } else {
    body.append(renderNoEditor());
  }

  el.append(body);
  return el;
}

function renderNoEditor(): HTMLElement {
  const el = document.createElement("div");
  el.className = "editor-welcome";

  const ico = document.createElement("div");
  ico.className = "welcome-icon";
  ico.innerHTML = icons.appMark();

  const title = document.createElement("div");
  title.className = "welcome-title";
  title.textContent = "No Editor";

  const sub = document.createElement("div");
  sub.className = "welcome-sub";
  sub.textContent = "Open a file from the navigator to start editing.";

  const actions = document.createElement("div");
  actions.className = "welcome-actions";

  const openBtn = document.createElement("button");
  openBtn.type = "button";
  openBtn.className = "welcome-pill-btn";
  openBtn.innerHTML = `${icons.folderOpen()}<span>Open Folder…</span>`;
  openBtn.onclick = () => void pickAndLoadWorkspace();

  actions.append(openBtn);
  el.append(ico, title, sub, actions);
  return el;
}

function renderReviewPane(): HTMLElement {
  const pane = document.createElement("div");
  pane.className = "review-pane";

  const convDiffs = state.conversations.flatMap((c) => c.items.filter((i) => i.kind === "diff"));

  const head = document.createElement("div");
  head.className = "review-head";

  const headLeft = document.createElement("div");
  headLeft.className = "review-head-left";
  const headIcon = document.createElement("span");
  headIcon.className = "review-head-icon";
  headIcon.innerHTML = icons.diff();
  const title = document.createElement("h2");
  title.className = "review-title";
  title.textContent = "Source-Control Review";
  headLeft.append(headIcon, title);

  if (convDiffs.length > 0) {
    const count = document.createElement("span");
    count.className = "review-count-pill";
    count.textContent = `${convDiffs.length} pending`;
    headLeft.append(count);
  }

  const back = document.createElement("button");
  back.type = "button";
  back.className = "btn-pill-sm";
  back.textContent = "Back to Canvas";
  back.onclick = () => {
    state.editorMode = "canvas";
    notify();
  };
  head.append(headLeft, back);
  pane.append(head);

  if (convDiffs.length > 0) {
    const lbl = document.createElement("div");
    lbl.className = "review-section-label";
    lbl.textContent = "Proposed Agent Changes";
    pane.append(lbl);
    for (const d of convDiffs) {
      pane.append(renderDiffCard(d, diffCallbacks));
    }
  }

  const gitLbl = document.createElement("div");
  gitLbl.className = "review-section-label";
  gitLbl.textContent = "Working Tree Diff";
  pane.append(gitLbl);

  if (state.gitDiffText.trim()) {
    pane.append(renderUnifiedGitDiff(state.gitDiffText.slice(0, 32000)));
  } else {
    const empty = document.createElement("div");
    empty.className = "review-empty";
    empty.innerHTML = `<div class="review-empty-icon">${icons.gitBranch()}</div>
      <div class="review-empty-title">${state.workspace ? "Working Tree Clean" : "No Workspace Open"}</div>
      <div class="review-empty-sub">${state.workspace ? "No uncommitted changes found in this repository." : "Open a folder containing a Git repository to review changes."}</div>`;
    pane.append(empty);
  }

  return pane;
}

function renderUnifiedGitDiff(rawDiff: string): HTMLElement {
  const container = document.createElement("div");
  container.className = "udiff-list";

  const chunks = rawDiff.split(/(?=^diff --git )/m).filter((c) => c.trim().length > 0);
  const blocks = chunks.length > 0 ? chunks : [rawDiff];

  for (const block of blocks) {
    const lines = block.replace(/\r\n/g, "\n").split("\n");
    const headerMatch = lines[0]?.match(/^diff --git a\/(.+?) b\/(.+)$/);
    const filePath = headerMatch ? headerMatch[2] : "Changes";

    let added = 0;
    let removed = 0;
    const bodyLines: { kind: "meta" | "hunk" | "add" | "del" | "ctx"; text: string }[] = [];

    for (const line of lines) {
      if (line.startsWith("diff --git ") || line.startsWith("index ") || line.startsWith("--- ") || line.startsWith("+++ ")) {
        continue;
      }
      if (line.startsWith("@@")) {
        bodyLines.push({ kind: "hunk", text: line });
      } else if (line.startsWith("+")) {
        added++;
        bodyLines.push({ kind: "add", text: line });
      } else if (line.startsWith("-")) {
        removed++;
        bodyLines.push({ kind: "del", text: line });
      } else {
        bodyLines.push({ kind: "ctx", text: line });
      }
    }

    const card = document.createElement("div");
    card.className = "diff-card";

    const head = document.createElement("div");
    head.className = "diff-card-head";
    const fileSpan = document.createElement("span");
    fileSpan.className = "diff-card-file";
    fileSpan.textContent = filePath;
    const stats = document.createElement("div");
    stats.className = "diff-card-stats";
    if (added > 0) {
      const a = document.createElement("span");
      a.className = "diff-stat add";
      a.textContent = `+${added}`;
      stats.append(a);
    }
    if (removed > 0) {
      const d = document.createElement("span");
      d.className = "diff-stat del";
      d.textContent = `-${removed}`;
      stats.append(d);
    }
    head.append(fileSpan, stats);

    const body = document.createElement("div");
    body.className = "udiff-body";
    for (const ln of bodyLines) {
      const row = document.createElement("div");
      row.className = `udiff-line ${ln.kind}`;
      row.textContent = ln.text || " ";
      body.append(row);
    }

    card.append(head, body);
    container.append(card);
  }

  return container;
}

function refreshTabBarsOnly(): void {
  const paneIds = getAllPaneIds();
  const canClose = paneIds.length > 1;
  document.querySelectorAll(".pane-shell").forEach((shell, idx) => {
    const id = paneIds[idx];
    const pane = id ? state.panes[id] : null;
    if (!pane) return;
    const oldBar = shell.querySelector(".tabbar");
    if (oldBar) oldBar.replaceWith(renderTabBar(pane, tabsCallbacks, canClose));
  });
}

function makeColResizer(target: "sidebar" | "inspector"): HTMLElement {
  const handle = document.createElement("div");
  handle.className = "resize-handle";
  if ((target === "sidebar" && !state.sidebarOpen) || (target === "inspector" && !state.inspectorOpen)) {
    handle.classList.add("hidden");
  }
  handle.onmousedown = (e) => {
    e.preventDefault();
    handle.classList.add("dragging");
    const startX = e.clientX;
    const cssVar = target === "sidebar" ? "--sidebar-w" : "--inspector-w";
    const startW =
      parseInt(getComputedStyle(document.documentElement).getPropertyValue(cssVar), 10) ||
      (target === "sidebar" ? 252 : 268);

    const onMove = (ev: MouseEvent) => {
      const delta = target === "sidebar" ? ev.clientX - startX : startX - ev.clientX;
      const min = target === "sidebar" ? 248 : 220;
      const max = 440;
      const next = Math.max(min, Math.min(max, startW + delta));
      document.documentElement.style.setProperty(cssVar, `${next}px`);
    };
    const onUp = () => {
      handle.classList.remove("dragging");
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      syncAllEditorsConfig();
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };
  return handle;
}

function makeDebugResizer(): HTMLElement {
  const handle = document.createElement("div");
  handle.className = "debug-resize" + (state.debugOpen ? "" : " hidden");
  handle.onmousedown = (e) => {
    e.preventDefault();
    handle.classList.add("dragging");
    const startY = e.clientY;
    const startH =
      parseInt(getComputedStyle(document.documentElement).getPropertyValue("--debug-h"), 10) || 210;
    const onMove = (ev: MouseEvent) => {
      const next = Math.max(112, Math.min(460, startH + (startY - ev.clientY)));
      document.documentElement.style.setProperty("--debug-h", `${next}px`);
    };
    const onUp = () => {
      handle.classList.remove("dragging");
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };
  return handle;
}

async function pickAndLoadWorkspace(): Promise<void> {
  const folder = await api.openFolder().catch(() => null);
  if (!folder) return;
  await loadWorkspace(folder);
}

async function loadWorkspace(folder: string): Promise<void> {
  state.workspace = folder;
  state.config.recentWorkspace = folder;
  state.tree = {};
  state.expandedDirs = new Set([folder]);
  state.selectedPath = folder;
  state.fileBuffers = {};
  state.panes = { "pane-root": { id: "pane-root", tabs: [], activeTabId: null } };
  state.splitRoot = { type: "pane", paneId: "pane-root" };
  state.activePaneId = "pane-root";
  state.taskStatus = "Ready";
  state.buildDiagnostics = [];
  state.diagnosticsEscalated = false;
  state.fileHistory = {};
  shellStartedFor = null;
  liveDiagsByPath.clear();
  applyAppearanceVars();
  await api.saveConfig(state.config).catch(() => {});
  await refreshDir(folder);
  await refreshGit(folder);
  void discoverTestFiles(folder);
  notify();
}

async function discoverTestFiles(cwd: string): Promise<void> {
  try {
    const files = await api.listWorkspaceFiles(cwd, false, 2000);
    state.testFiles = files.filter((p) => {
      const n = basename(p).toLowerCase();
      return (
        n.includes(".test.") ||
        n.includes(".spec.") ||
        n.startsWith("test_") ||
        n.endsWith("_test.go") ||
        n.endsWith("_test.rs")
      );
    });
    notify();
  } catch {
    state.testFiles = [];
  }
}

async function refreshDir(path: string): Promise<void> {
  try {
    state.tree[path] = await api.listDir(path, state.showIgnoredFiles);
  } catch {
    // keep previous entries
  }
}

async function toggleShowIgnored(): Promise<void> {
  state.showIgnoredFiles = !state.showIgnoredFiles;
  for (const dir of Array.from(state.expandedDirs)) {
    await refreshDir(dir);
  }
  notify();
}

async function refreshGit(cwd: string): Promise<void> {
  try {
    const [info, status] = await Promise.all([api.gitInfo(cwd), api.gitStatus(cwd)]);
    state.git = info;
    state.gitStatus = status;
  } catch {
    state.git = { current: "", branches: [], dirty: false };
    state.gitStatus = { current: "", dirty: false, entries: [] };
  }
  notify();
}

async function loadFileHistory(path: string): Promise<void> {
  if (!state.workspace) return;
  try {
    state.fileHistory[path] = await api.gitFileHistory(state.workspace, path, 30);
    notify();
  } catch {
    state.fileHistory[path] = [];
    notify();
  }
}

async function checkoutBranch(branch: string): Promise<void> {
  if (!state.workspace) return;
  try {
    state.git = await api.gitCheckout(state.workspace, branch);
    state.taskStatus = `Switched to ${branch}`;
    await refreshGit(state.workspace);
  } catch (err) {
    state.taskStatus = String(err).slice(0, 60);
  }
  notify();
}

async function toggleDir(path: string): Promise<void> {
  if (state.expandedDirs.has(path)) {
    state.expandedDirs.delete(path);
    notify();
    return;
  }
  state.expandedDirs.add(path);
  await refreshDir(path);
  notify();
}

async function openFile(
  path: string,
  opts?: { paneId?: string; line?: number; col?: number; recordHistory?: boolean; split?: boolean },
): Promise<void> {
  const resolved = resolveWorkspacePath(state.workspace, path);
  const recordHistory = opts?.recordHistory !== false;

  if (!state.fileBuffers[resolved]) {
    try {
      const content = await api.readFile(resolved);
      state.lastError = null;
      state.fileBuffers[resolved] = {
        path: resolved,
        name: basename(resolved),
        content,
        savedContent: content,
        dirty: false,
        indentWidth: defaultIndentForPath(resolved),
        lineEnding: detectLineEnding(content),
        encoding: "UTF-8",
      };
    } catch (err) {
      state.lastError = { path: resolved, message: String(err) };
      state.taskStatus = `Open Failed`;
      notify();
      return;
    }
  }

  const tabItem = {
    id: `file-${crypto.randomUUID().slice(0, 8)}`,
    kind: "file" as const,
    path: resolved,
    title: basename(resolved),
  };

  let targetPaneId = opts?.paneId ?? state.activePaneId;
  if (opts?.split) {
    targetPaneId = splitPaneWithNode(targetPaneId, "horizontal", tabItem);
  } else {
    openTabInPane(targetPaneId, tabItem);
  }

  state.selectedPath = resolved;
  state.editorMode = "canvas";
  if (recordHistory) pushHistory(resolved);
  if (state.inspectorTab === "history") void loadFileHistory(resolved);
  notify();

  const buf = state.fileBuffers[resolved];
  if (buf) {
    const rec = getOrCreatePaneEditor(targetPaneId);
    const bps = state.breakpoints
      .filter((b) => b.path === resolved)
      .map((b) => ({ line: b.line, enabled: b.enabled }));
    rec.editor.open(buf.path, buf.content, buf.indentWidth, bps);
    if (opts?.line) {
      requestAnimationFrame(() => rec.editor.revealLine(opts.line!, opts.col ?? 1));
    }
  }
}

function pushHistory(path: string): void {
  if (state.navHistory[state.navIndex] === path) return;
  state.navHistory = state.navHistory.slice(0, state.navIndex + 1);
  state.navHistory.push(path);
  state.navIndex = state.navHistory.length - 1;
}

async function saveActiveFile(): Promise<void> {
  const buf = activeFileBuffer();
  if (!buf) return;
  try {
    await api.writeFile(buf.path, buf.content);
    buf.savedContent = buf.content;
    buf.dirty = false;
    state.taskStatus = `Saved ${buf.name}`;
    if (state.workspace) void refreshGit(state.workspace);
    notify();
  } catch (err) {
    state.taskStatus = String(err).slice(0, 60);
    notify();
  }
}

async function createNewFile(parentDir: string): Promise<void> {
  const name = window.prompt("New file name:");
  if (!name?.trim()) return;
  const fullPath = joinPath(parentDir, name.trim());
  try {
    await api.createEntry(fullPath, false);
    await refreshDir(parentDir);
    await openFile(fullPath);
  } catch (err) {
    state.taskStatus = String(err).slice(0, 60);
    notify();
  }
}

async function runWorkspaceSearch(query: string): Promise<void> {
  state.findQuery = query;
  if (!state.workspace || !query.trim()) {
    state.findResults = [];
    notify();
    return;
  }
  state.findSearching = true;
  notify();

  try {
    if (!state.findRegex) {
      state.findResults = await api.searchWorkspace(
        state.workspace,
        query,
        state.findCaseSensitive,
        state.showIgnoredFiles,
        250,
      );
    } else {
      const re = new RegExp(query, state.findCaseSensitive ? "" : "i");
      const files = await api.listWorkspaceFiles(state.workspace, state.showIgnoredFiles, 800);
      const out: SearchMatch[] = [];
      for (const f of files) {
        if (out.length >= 250) break;
        const text = await api.readFile(f).catch(() => "");
        if (!text) continue;
        const lines = text.split("\n");
        for (let i = 0; i < lines.length; i++) {
          const m = re.exec(lines[i]);
          if (m) {
            out.push({ path: f, line: i + 1, col: m.index + 1, text: lines[i].slice(0, 220) });
            if (out.length >= 250) break;
          }
        }
      }
      state.findResults = out;
    }
  } catch {
    state.findResults = [];
  } finally {
    state.findSearching = false;
    notify();
  }
}

async function setEditorMode(mode: EditorMode): Promise<void> {
  state.editorMode = mode;
  if (mode === "review" && state.workspace) {
    state.gitDiffText = await api.gitDiff(state.workspace, null).catch(() => "");
  } else if (mode === "assistant" && getAllPaneIds().length < 2) {
    const conv = activeConversation();
    splitPaneWithNode(state.activePaneId, "horizontal", {
      id: `conv-${crypto.randomUUID().slice(0, 8)}`,
      kind: "conversation",
      conversationId: conv.id,
      title: conv.title,
    });
  }
  notify();
}

async function setWorkspaceTheme(presetId: string | null): Promise<void> {
  if (!state.workspace) return;
  if (presetId) state.config.workspaceThemes[state.workspace] = presetId;
  else delete state.config.workspaceThemes[state.workspace];
  applyAppearanceVars();
  await api.saveConfig(state.config).catch(() => {});
  notify();
}

async function toggleEditorOption(key: "lineWrapping" | "quietDiagnostics" | "ligatures"): Promise<void> {
  state.config.appearance[key] = !state.config.appearance[key];
  applyAppearanceVars();
  syncAllEditorsConfig();
  await api.saveConfig(state.config).catch(() => {});
  notify();
}

async function runProjectTask(customCmd?: string): Promise<void> {
  if (!state.workspace) return;
  const cmd = customCmd || state.config.runCommand;
  state.taskRunning = true;
  state.taskExitCode = null;
  state.taskStartedAt = Date.now();
  state.taskStatus = `Running ${cmd}`;
  state.diagnosticsEscalated = false;
  if (state.config.appearance.autoOpenDebug) state.debugOpen = true;

  const ev: TerminalEvent = { stream: "status", data: `$ ${cmd}`, source: "task", timestamp: Date.now() };
  state.terminalLines.push(ev);
  activeReport = {
    id: crypto.randomUUID(),
    command: cmd,
    startedAt: Date.now(),
    finishedAt: null,
    exitCode: null,
    status: "running",
    output: [ev],
  };
  state.reports.unshift(activeReport);
  if (state.reports.length > 20) state.reports.pop();
  notify();

  try {
    await api.runTask(state.workspace, cmd);
  } catch (err) {
    state.taskRunning = false;
    state.taskExitCode = -1;
    state.taskStatus = "Run Failed";
    const errEv: TerminalEvent = { stream: "stderr", data: String(err), source: "task", timestamp: Date.now() };
    state.terminalLines.push(errEv);
    activeReport.output.push(errEv);
    activeReport.status = "failed";
    activeReport.finishedAt = Date.now();
    notify();
  }
}

async function stopProjectTask(): Promise<void> {
  await api.stopTask().catch(() => {});
  state.taskRunning = false;
  state.taskStatus = "Stopped";
  if (activeReport && activeReport.status === "running") {
    activeReport.status = "failed";
    activeReport.finishedAt = Date.now();
  }
  notify();
}

async function toggleDebugArea(): Promise<void> {
  state.debugOpen = !state.debugOpen;
  if (state.debugOpen && state.workspace && shellStartedFor !== state.workspace) {
    try {
      await api.terminalStart(state.workspace);
      shellStartedFor = state.workspace;
    } catch (err) {
      state.terminalLines.push({ stream: "stderr", data: String(err), source: "shell", timestamp: Date.now() });
    }
  }
  notify();
}

function createAndOpenConversation(split: boolean): void {
  const conv = createConversation(state.config.activeProviderId, "New Conversation");
  state.conversations.unshift(conv);
  openConversation(conv.id, split);
}

function openConversation(convId: string, _split: boolean): void {
  const conv = state.conversations.find((c) => c.id === convId);
  if (!conv) return;
  conv.unread = false;
  state.activeConversationId = conv.id;
  state.sidebarOpen = true;
  state.sidebarMode = "assistant";
  notify();
  requestAnimationFrame(() => document.getElementById(`sb-agent-composer-${conv.id}`)?.focus());
}

function jumpToNextWaitingConversation(): void {
  const waiting = state.conversations.filter((c) => !c.archived && c.status === "waiting_permission");
  const pool =
    waiting.length > 0
      ? waiting
      : state.conversations.filter(
          (c) => !c.archived && (c.status === "streaming" || c.status === "connecting"),
        );
  if (pool.length === 0) return;
  const curIdx = pool.findIndex((c) => c.id === state.activeConversationId);
  const next = pool[(curIdx + 1) % pool.length];
  openConversation(next.id, false);
}

function createNewGroup(): void {
  const name = window.prompt("Group name:");
  if (!name?.trim()) return;
  const conv = createConversation(state.config.activeProviderId, "New Conversation", name.trim());
  state.conversations.unshift(conv);
  openConversation(conv.id, false);
}

function deleteConversations(ids: string[]): void {
  const idSet = new Set(ids);
  state.conversations = state.conversations.filter((c) => !idSet.has(c.id));
  for (const pane of Object.values(state.panes)) {
    pane.tabs = pane.tabs.filter((t) => t.kind !== "conversation" || !idSet.has(t.conversationId));
    if (pane.activeTabId && !pane.tabs.some((t) => t.id === pane.activeTabId)) {
      pane.activeTabId = pane.tabs[0]?.id ?? null;
    }
  }
  if (idSet.has(state.activeConversationId)) {
    if (state.conversations.length === 0) {
      state.conversations.push(createConversation(state.config.activeProviderId, "New Conversation"));
    }
    state.activeConversationId = state.conversations[0].id;
  }
  notify();
}

async function savePlanArtifact(convId: string): Promise<void> {
  if (!state.workspace) return;
  const conv = state.conversations.find((c) => c.id === convId);
  if (!conv) return;
  const planPath = joinPath(state.workspace, ".wcode/plan.md");
  try {
    await api.writeFile(planPath, conv.planMarkdown);
    state.taskStatus = "Saved plan.md";
    await refreshDir(state.workspace);
    notify();
  } catch (err) {
    state.taskStatus = String(err).slice(0, 60);
    notify();
  }
}

async function switchProvider(convId: string, providerId: string): Promise<void> {
  const conv = state.conversations.find((c) => c.id === convId);
  state.config.activeProviderId = providerId;
  if (conv) conv.providerId = providerId;
  state.commandsLoadingProviderId = null;
  await api.saveConfig(state.config).catch(() => {});
  await api.agentSwitchProvider().catch(() => {});
  notify();
  void requestProviderCommands(convId);
}

async function requestProviderCommands(convId: string): Promise<void> {
  const conv = state.conversations.find((c) => c.id === convId) ?? activeConversation();
  const provider = state.config.providers.find((p) => p.id === conv.providerId);
  if (!provider || provider.kind !== "acp") return;
  if (state.commandsLoadingProviderId === provider.id) return;

  state.commandsLoadingProviderId = provider.id;
  refreshSlashMenu();
  try {
    const cmds = await api.agentListCommands(conv.id, provider.id, state.workspace ?? ".");
    if (cmds.length > 0) state.commandsByProvider[provider.id] = cmds;
  } catch {
    // Keep previously cached commands.
  } finally {
    if (state.commandsLoadingProviderId === provider.id) state.commandsLoadingProviderId = null;
    refreshSlashMenu();
  }
}

async function sendAgentPrompt(convId: string, prompt: string): Promise<void> {
  const conv = state.conversations.find((c) => c.id === convId) ?? activeConversation();
  const isPlan = prompt.startsWith("/plan");
  if (conv.items.length === 0) {
    conv.title = prompt.length > 42 ? `${prompt.slice(0, 42)}…` : prompt;
    for (const pane of Object.values(state.panes)) {
      for (const t of pane.tabs) {
        if (t.kind === "conversation" && t.conversationId === conv.id) t.title = conv.title;
      }
    }
  }

  const history = conv.items
    .filter((i) => i.kind === "user" || i.kind === "assistant")
    .map((i) => ({ role: i.kind === "user" ? "user" : "assistant", content: i.text ?? "" }))
    .slice(-16);

  conv.items.push({ id: crypto.randomUUID(), kind: "user", text: prompt });

  if (isPlan) {
    pendingPlanPromptConv.add(conv.id);
    conv.planApproved = null;
    conv.artifactTab = "plan";
  }

  conv.status = "connecting";
  conv.statusDetail = "Connecting";
  notify();

  const buf = activeFileBuffer();
  try {
    await api.agentSendPrompt({
      conversationId: conv.id,
      providerId: conv.providerId || state.config.activeProviderId,
      cwd: state.workspace ?? ".",
      prompt,
      history,
      activeFilePath: buf?.path ?? null,
      activeFileContent: buf?.content ?? null,
    });
  } catch (err) {
    conv.status = "error";
    conv.statusDetail = "Failed";
    conv.items.push({ id: crypto.randomUUID(), kind: "error", text: String(err) });
    notify();
  }
}

async function stopAgent(convId: string): Promise<void> {
  const conv = state.conversations.find((c) => c.id === convId);
  if (!conv) return;
  await api.agentStop(conv.id, conv.providerId || state.config.activeProviderId).catch(() => {});
  conv.status = "idle";
  conv.statusDetail = "Stopped";
  notify();
}

async function handlePlanDecision(convId: string, approved: boolean): Promise<void> {
  const conv = state.conversations.find((c) => c.id === convId);
  if (!conv) return;
  conv.planApproved = approved;
  if (!approved) {
    notify();
    return;
  }
  let prompt = `Implement the following approved plan carefully:\n\n${conv.planMarkdown}`;
  if (conv.planAnnotations.length > 0) {
    const notes = conv.planAnnotations.map((a) => `- [${a.target}]: ${a.text}`).join("\n");
    prompt += `\n\nAttached inline annotations:\n${notes}`;
  }
  await sendAgentPrompt(conv.id, prompt);
}

async function answerPermission(
  convId: string,
  item: TranscriptItem,
  optionId: string | null,
  label: string,
): Promise<void> {
  if (!item.requestId) return;
  item.resolvedLabel = label;
  const conv = state.conversations.find((c) => c.id === convId);
  if (conv) {
    conv.status = "streaming";
    conv.statusDetail = "Working";
  }
  notify();
  await api.agentResolvePermission(item.requestId, optionId).catch(() => {});
}

async function acceptDiff(item: TranscriptItem): Promise<void> {
  if (!item.path) return;
  const resolved = resolveWorkspacePath(state.workspace, item.path);
  try {
    if (item.status !== "applied") {
      await api.writeFile(resolved, item.newContent ?? "");
    }
    item.status = "accepted";
    item.applied = true;
    const buf = state.fileBuffers[resolved];
    if (buf) {
      buf.content = item.newContent ?? "";
      buf.savedContent = buf.content;
      buf.dirty = false;
      for (const { editor } of paneEditors.values()) {
        editor.replaceContent(resolved, buf.content);
      }
    }
    if (state.workspace) {
      void refreshDir(state.workspace);
      void refreshGit(state.workspace);
    }
    notify();
  } catch (err) {
    state.taskStatus = String(err).slice(0, 60);
    notify();
  }
}

async function rejectDiff(item: TranscriptItem): Promise<void> {
  if (!item.path) return;
  const resolved = resolveWorkspacePath(state.workspace, item.path);
  try {
    if (item.applied || item.status === "applied") {
      await api.writeFile(resolved, item.oldContent ?? "");
      const buf = state.fileBuffers[resolved];
      if (buf) {
        buf.content = item.oldContent ?? "";
        buf.savedContent = buf.content;
        buf.dirty = false;
        for (const { editor } of paneEditors.values()) {
          editor.replaceContent(resolved, buf.content);
        }
      }
    }
    item.status = "rejected";
    item.applied = false;
    notify();
  } catch (err) {
    state.taskStatus = String(err).slice(0, 60);
    notify();
  }
}

function handleAgentEvent(ev: AgentEvent): void {
  const conv = state.conversations.find((c) => c.id === ev.conversationId) ?? activeConversation();
  const curTab = activeTab();
  const isVisible = curTab?.kind === "conversation" && curTab.conversationId === conv.id;

  switch (ev.type) {
    case "available_commands":
      state.commandsByProvider[ev.providerId] = ev.commands;
      if (state.commandsLoadingProviderId === ev.providerId) state.commandsLoadingProviderId = null;
      refreshSlashMenu();
      break;
    case "status":
      conv.status =
        ev.state === "streaming" || ev.state === "connecting" || ev.state === "waiting_permission" || ev.state === "error"
          ? ev.state
          : "idle";
      conv.statusDetail = ev.detail;
      notify();
      break;
    case "text_delta": {
      const msg = getOrCreateAssistantMsg(conv);
      msg.text = (msg.text ?? "") + ev.text;
      if (!isVisible) conv.unread = true;
      if (isVisible && patchStreamingAssistantItem(conv.id, msg)) return;
      notify();
      break;
    }
    case "thought_delta": {
      const msg = getOrCreateAssistantMsg(conv);
      msg.thought = (msg.thought ?? "") + ev.text;
      if (!isVisible) conv.unread = true;
      if (isVisible && patchStreamingAssistantItem(conv.id, msg)) return;
      notify();
      break;
    }
    case "plan_update":
      conv.planTitle = ev.title || "Implementation Plan";
      conv.planMarkdown = ev.markdown;
      conv.planApproved = null;
      conv.artifactTab = "plan";
      conv.items.push({ id: crypto.randomUUID(), kind: "plan_ref", title: conv.planTitle });
      if (!isVisible) conv.unread = true;
      notify();
      break;
    case "tool_call": {
      const existing = conv.items.find((i) => i.kind === "tool" && i.toolId === ev.id);
      if (existing) {
        existing.title = ev.title;
        existing.status = ev.status;
        existing.detail = ev.detail;
      } else {
        conv.items.push({
          id: crypto.randomUUID(),
          kind: "tool",
          toolId: ev.id,
          title: ev.title,
          toolKind: ev.kind,
          status: ev.status,
          detail: ev.detail,
          collapsed: true,
        });
      }
      conv.statusDetail = ev.title;
      notify();
      break;
    }
    case "diff":
      conv.items.push({
        id: crypto.randomUUID(),
        kind: "diff",
        diffId: ev.id,
        path: ev.path,
        oldContent: ev.oldContent,
        newContent: ev.newContent,
        status: ev.status,
        applied: ev.applied,
      });
      conv.artifactTab = "changes";
      if (ev.applied) {
        const resolved = resolveWorkspacePath(state.workspace, ev.path);
        const buf = state.fileBuffers[resolved];
        if (buf) {
          buf.content = ev.newContent;
          buf.savedContent = ev.newContent;
          buf.dirty = false;
          for (const { editor } of paneEditors.values()) {
            editor.replaceContent(resolved, ev.newContent);
          }
        }
      }
      if (!isVisible) conv.unread = true;
      notify();
      break;
    case "permission_request":
      conv.status = "waiting_permission";
      conv.statusDetail = "Awaiting Input";
      conv.items.push({
        id: crypto.randomUUID(),
        kind: "permission",
        requestId: ev.requestId,
        toolId: ev.toolCallId,
        title: ev.title,
        detail: ev.detail,
        options: ev.options,
      });
      if (!isVisible) conv.unread = true;
      notify();
      break;
    case "turn_done": {
      const msgId = activeAssistantMsgId[conv.id];
      const msg = conv.items.find((i) => i.id === msgId);
      delete activeAssistantMsgId[conv.id];
      conv.status = "idle";
      conv.statusDetail = "Ready";
      if (msg?.text) {
        if (pendingPlanPromptConv.has(conv.id)) {
          pendingPlanPromptConv.delete(conv.id);
          conv.planMarkdown = msg.text;
          conv.planApproved = null;
          conv.artifactTab = "plan";
          conv.items.push({ id: crypto.randomUUID(), kind: "plan_ref", title: conv.planTitle });
        }
        for (const blk of extractFileBlocks(msg.text)) {
          void queueExtractedDiff(conv.id, blk.path, blk.content);
        }
      }
      notify();
      break;
    }
    case "error":
      delete activeAssistantMsgId[conv.id];
      pendingPlanPromptConv.delete(conv.id);
      conv.status = "error";
      conv.statusDetail = ev.statusCode ? `HTTP ${ev.statusCode}` : "Error";
      conv.items.push({
        id: crypto.randomUUID(),
        kind: "error",
        statusCode: ev.statusCode ?? null,
        text: ev.message,
      });
      if (!isVisible) conv.unread = true;
      notify();
      break;
  }
}

async function queueExtractedDiff(convId: string, rawPath: string, newContent: string): Promise<void> {
  const conv = state.conversations.find((c) => c.id === convId);
  if (!conv) return;
  const resolved = resolveWorkspacePath(state.workspace, rawPath);
  const oldContent = await api.readFile(resolved).catch(() => "");
  conv.items.push({
    id: crypto.randomUUID(),
    kind: "diff",
    diffId: crypto.randomUUID(),
    path: resolved,
    oldContent,
    newContent,
    status: "pending",
    applied: false,
  });
  conv.artifactTab = "changes";
  notify();
}

function getOrCreateAssistantMsg(conv: Conversation): TranscriptItem {
  const existingId = activeAssistantMsgId[conv.id];
  if (existingId) {
    const found = conv.items.find((i) => i.id === existingId);
    if (found) return found;
  }
  const msg: TranscriptItem = { id: crypto.randomUUID(), kind: "assistant", text: "" };
  activeAssistantMsgId[conv.id] = msg.id;
  conv.items.push(msg);
  return msg;
}

const NAV_TAB_ORDER: NavigatorTab[] = [
  "project",
  "source_control",
  "bookmarks",
  "find",
  "issues",
  "tests",
  "debug",
  "breakpoints",
  "reports",
];

const INSPECTOR_TAB_ORDER: InspectorTab[] = ["file", "history", "quick_help", "workspace"];

function wireShortcuts(): void {
  window.addEventListener("keydown", (e) => {
    const mod = e.ctrlKey || e.metaKey;
    const target = e.target as HTMLElement | null;
    const inTextInput =
      target?.tagName === "INPUT" ||
      target?.tagName === "TEXTAREA" ||
      Boolean(target?.isContentEditable);

    if (e.key === "Escape") {
      closeActiveMenu();
      closeJumpPopup();
      closeAnyPopover();
      return;
    }

    if (!mod) return;

    if (e.altKey && e.key === "0") {
      e.preventDefault();
      state.inspectorOpen = !state.inspectorOpen;
      notify();
      return;
    }
    if (e.altKey && /^[1-4]$/.test(e.key)) {
      e.preventDefault();
      state.inspectorOpen = true;
      state.inspectorTab = INSPECTOR_TAB_ORDER[Number(e.key) - 1];
      notify();
      return;
    }
    if (e.altKey && e.key.toLowerCase() === "j") {
      e.preventDefault();
      state.sidebarOpen = true;
      notify();
      requestAnimationFrame(() => document.getElementById("sidebar-filter-input")?.focus());
      return;
    }

    if (e.shiftKey && e.key.toLowerCase() === "y") {
      e.preventDefault();
      void toggleDebugArea();
      return;
    }
    if (e.shiftKey && e.key.toLowerCase() === "f") {
      e.preventDefault();
      state.sidebarOpen = true;
      state.sidebarMode = "navigators";
      state.navigatorTab = "find";
      notify();
      requestAnimationFrame(() => document.getElementById("find-navigator-input")?.focus());
      return;
    }
    if (e.shiftKey && (e.key === "{" || e.key === "[")) {
      e.preventDefault();
      cycleTabInActivePane(-1);
      notify();
      return;
    }
    if (e.shiftKey && (e.key === "}" || e.key === "]")) {
      e.preventDefault();
      cycleTabInActivePane(1);
      notify();
      return;
    }

    if (!e.altKey && !e.shiftKey && e.key === "0") {
      e.preventDefault();
      state.sidebarOpen = !state.sidebarOpen;
      notify();
      return;
    }
    if (!e.altKey && !e.shiftKey && /^[1-9]$/.test(e.key)) {
      e.preventDefault();
      state.sidebarOpen = true;
      state.sidebarMode = "navigators";
      state.navigatorTab = NAV_TAB_ORDER[Number(e.key) - 1];
      if (state.navigatorTab === "source_control" && state.workspace) void refreshGit(state.workspace);
      notify();
      return;
    }

    if (!e.altKey && !e.shiftKey) {
      const k = e.key.toLowerCase();
      if (k === "k" && !inTextInput) {
        e.preventDefault();
        state.terminalLines = [];
        notify();
      } else if (k === "o") {
        e.preventDefault();
        void pickAndLoadWorkspace();
      } else if (k === ",") {
        e.preventDefault();
        toolbarActions.onOpenAppearance();
      } else if (k === "p") {
        e.preventDefault();
        openQuickOpenModal();
      } else if (k === "s") {
        e.preventDefault();
        void saveActiveFile();
      }
    }
  });

  window.addEventListener("click", () => {
    closeActiveMenu();
    closeJumpPopup();
    closeAnyPopover();
  });
}

function collectWorkspaceFiles(): string[] {
  const out: string[] = [];
  for (const entries of Object.values(state.tree)) {
    for (const entry of entries) {
      if (!entry.isDir) out.push(entry.path);
    }
  }
  return out;
}

function fuzzyMatch(query: string, text: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  let qi = 0;
  for (let i = 0; i < t.length && qi < q.length; i++) {
    if (t[i] === q[qi]) qi++;
  }
  return qi === q.length;
}

function openQuickOpenModal(): void {
  const existing = document.querySelector(".quick-open-backdrop");
  if (existing) {
    existing.remove();
    return;
  }

  const allFiles = collectWorkspaceFiles();
  const backdrop = document.createElement("div");
  backdrop.className = "quick-open-backdrop";
  const modal = document.createElement("div");
  modal.className = "quick-open-modal";
  const input = document.createElement("input");
  input.className = "quick-open-input";
  input.type = "text";
  input.placeholder = allFiles.length > 0 ? "Open Quickly…" : "Open a Folder First…";
  const list = document.createElement("div");
  list.className = "quick-open-list";

  let activeIdx = 0;
  let filtered: string[] = [];

  const renderList = () => {
    const q = input.value.trim();
    filtered = allFiles.filter((p) => fuzzyMatch(q, p)).slice(0, 40);
    if (activeIdx >= filtered.length) activeIdx = Math.max(0, filtered.length - 1);
    list.innerHTML = "";
    filtered.forEach((fullPath, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "quick-open-item" + (idx === activeIdx ? " active" : "");
      const name = basename(fullPath);
      const rel =
        state.workspace && fullPath.toLowerCase().startsWith(state.workspace.toLowerCase())
          ? fullPath.slice(state.workspace.length).replace(/^[\\/]+/, "")
          : fullPath;
      btn.innerHTML = `${fileIcon(name)}<span>${escapeText(name)}</span><span class="quick-open-path">${escapeText(rel)}</span>`;
      btn.onclick = () => {
        backdrop.remove();
        void openFile(fullPath);
      };
      list.append(btn);
    });
  };

  input.oninput = () => {
    activeIdx = 0;
    renderList();
  };
  input.onkeydown = (ev) => {
    if (ev.key === "Escape") {
      ev.preventDefault();
      backdrop.remove();
    } else if (ev.key === "ArrowDown" && filtered.length > 0) {
      ev.preventDefault();
      activeIdx = (activeIdx + 1) % filtered.length;
      renderList();
    } else if (ev.key === "ArrowUp" && filtered.length > 0) {
      ev.preventDefault();
      activeIdx = (activeIdx - 1 + filtered.length) % filtered.length;
      renderList();
    } else if (ev.key === "Enter" && filtered[activeIdx]) {
      ev.preventDefault();
      const target = filtered[activeIdx];
      backdrop.remove();
      void openFile(target);
    }
  };
  backdrop.onclick = (ev) => {
    if (ev.target === backdrop) backdrop.remove();
  };

  modal.append(input, list);
  backdrop.append(modal);
  document.body.append(backdrop);
  renderList();
  input.focus();
}

function wireFocusAndSystemTheme(): void {
  const applyFocus = (focused: boolean) => {
    state.windowFocused = focused;
    document.documentElement.classList.toggle("window-inactive", !focused);
  };
  api.onFocusChanged(applyFocus).catch(() => {});
  window.addEventListener("focus", () => applyFocus(true));
  window.addEventListener("blur", () => applyFocus(false));

  const mq = window.matchMedia?.("(prefers-color-scheme: light)");
  mq?.addEventListener?.("change", () => {
    if (state.config.appearance.colorScheme === "system") {
      applyAppearanceVars();
      notify();
    }
  });

  let wasNarrow = window.innerWidth < 920;
  window.addEventListener("resize", () => {
    const isNarrow = window.innerWidth < 920;
    if (isNarrow !== wasNarrow) {
      wasNarrow = isNarrow;
      const tb = document.querySelector(".toolbar");
      if (tb) tb.replaceWith(renderToolbar(toolbarActions));
    }
  });
}

async function bootstrap(): Promise<void> {
  subscribe(renderShell);
  wireShortcuts();
  wireFocusAndSystemTheme();

  try {
    const raw = await api.getConfig();
    state.config = normalizeConfig(raw);
    activeConversation().providerId = state.config.activeProviderId;
  } catch {
    // keep defaults
  }

  applyAppearanceVars();
  renderShell();

  await api.onAgentEvent(handleAgentEvent).catch(() => {});
  await api
    .onTerminalEvent((ev) => {
      const stamped: TerminalEvent = { ...ev, timestamp: Date.now() };
      state.terminalLines.push(stamped);
      if (state.terminalLines.length > 1000) {
        state.terminalLines.splice(0, state.terminalLines.length - 1000);
      }
      if (ev.source === "task" && activeReport && activeReport.status === "running") {
        activeReport.output.push(stamped);
      }
      if (ev.source === "task") {
        if (ev.stream === "exit") {
          state.taskRunning = false;
          state.taskExitCode = ev.code ?? -1;
          state.taskStatus = ev.code === 0 ? "Build Succeeded" : `Exited (${ev.code ?? -1})`;
          state.buildDiagnostics = parseBuildDiagnostics(
            activeReport ? activeReport.output : state.terminalLines,
          );
          state.diagnosticsEscalated = true;
          syncAllEditorsConfig();
          if (activeReport) {
            activeReport.exitCode = ev.code ?? -1;
            activeReport.status = ev.code === 0 ? "succeeded" : "failed";
            activeReport.finishedAt = Date.now();
          }
          notify();
          return;
        }
        if (ev.stream === "status") {
          state.taskRunning = true;
          state.taskStatus = `Running ${ev.data}`;
          notify();
          return;
        }
      }
      appendDebugLine(stamped, debugCallbacks);
    })
    .catch(() => {});

  if (state.config.recentWorkspace) {
    await loadWorkspace(state.config.recentWorkspace);
  }
}

function escapeText(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

void bootstrap();
