import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";

import { extractFileBlocks } from "./diff";
import { CodeEditor } from "./editor";
import { fileIcon } from "./icons";
import { api } from "./ipc";
import {
  activeConversation,
  applyAppearanceVars,
  basename,
  createConversation,
  joinPath,
  notify,
  resolveWorkspacePath,
  state,
  subscribe,
} from "./state";
import type { AgentEvent, TranscriptItem } from "./types";
import { closeAnyPopover, patchStreamingAssistantItem, refreshSlashMenu } from "./ui/agent";
import { renderDiffCard } from "./ui/diff_card";
import { renderInspector } from "./ui/inspector";
import {
  openAppearanceModal,
  openCustomizeToolbarModal,
  openProvidersModal,
} from "./ui/modals";
import { renderPlanPane } from "./ui/plan";
import { renderSidebar } from "./ui/sidebar";
import { renderStatusBar } from "./ui/statusbar";
import { renderJumpBar, renderTabBar } from "./ui/tabs";
import { appendTerminalLine, renderTerminalDrawer } from "./ui/terminal";
import { renderToolbar, type ToolbarActions } from "./ui/toolbar";

const root = document.getElementById("app")!;
let editorHost: HTMLElement | null = null;
let codeEditor: CodeEditor | null = null;
let activeAssistantMsgId: Record<string, string> = {};
let pendingPlanPromptConv = new Set<string>();
let shellStartedFor: string | null = null;
let lastFileError: { path: string; message: string } | null = null;

function ensureEditor(): CodeEditor {
  if (!editorHost) {
    editorHost = document.createElement("div");
    editorHost.className = "cm-host";
  }
  if (!codeEditor) {
    codeEditor = new CodeEditor(editorHost, {
      onChange: (path, content) => {
        const tab = state.tabs.find((t) => t.path === path);
        if (!tab) return;
        tab.content = content;
        const dirtyNow = content !== tab.savedContent;
        if (tab.dirty !== dirtyNow) {
          tab.dirty = dirtyNow;
          renderChromeOnly();
        }
      },
      onSave: () => {
        void saveActiveTab();
      },
      onCursor: (line, col) => {
        state.cursor = { line, col };
        const el = document.querySelector(".statusbar");
        if (el) el.replaceWith(renderStatusBar(statusBarCallbacks));
      },
      onDiagnostics: (errors, warnings) => {
        if (state.diagnostics.errors === errors && state.diagnostics.warnings === warnings) return;
        state.diagnostics = { errors, warnings };
        queueMicrotask(() => {
          const tb = document.querySelector(".toolbar");
          if (tb) tb.replaceWith(renderToolbar(toolbarActions));
        });
      },
    });
    codeEditor.setQuietDiagnostics(state.config.appearance.quietDiagnostics);
  }
  return codeEditor;
}

const toolbarActions: ToolbarActions = {
  onRunToggle: () => {
    void runProjectTask();
  },
  onNewConversation: () => {
    createAndFocusConversation();
  },
  onOpenFolder: () => {
    void pickAndLoadWorkspace();
  },
  onOpenCustomize: () => openCustomizeToolbarModal(),
  onOpenAppearance: () =>
    openAppearanceModal(
      (enabled) => {
        codeEditor?.setQuietDiagnostics(enabled);
        notify();
      },
      () => codeEditor?.refreshMeasure(),
    ),
  onOpenProviders: () => openProvidersModal(),
  onHistoryBack: () => {
    if (state.navIndex <= 0) return;
    state.navIndex--;
    const target = state.navHistory[state.navIndex];
    if (target) void openFile(target, false);
  },
  onHistoryForward: () => {
    if (state.navIndex >= state.navHistory.length - 1) return;
    state.navIndex++;
    const target = state.navHistory[state.navIndex];
    if (target) void openFile(target, false);
  },
};

const statusBarCallbacks = {
  onToggleTerminal: () => {
    void toggleTerminal();
  },
  onCheckoutBranch: (branch: string) => {
    void checkoutBranch(branch);
  },
};

const diffCallbacks = {
  onAccept: (item: TranscriptItem) => {
    void acceptDiff(item);
  },
  onReject: (item: TranscriptItem) => {
    void rejectDiff(item);
  },
  onOpenFile: (path: string) => {
    void openFile(path);
  },
  onComment: (item: TranscriptItem, comment: string) => {
    const fileLabel = item.path ?? "the file";
    state.inspectorMode = "agent";
    notify();
    void sendAgentPrompt(`Review comment on \`${fileLabel}\`: ${comment}`);
  },
};

const agentCallbacks = {
  onSend: (prompt: string) => {
    void sendAgentPrompt(prompt);
  },
  onStop: () => {
    void stopAgent();
  },
  onSwitchProvider: (providerId: string) => {
    void switchProvider(providerId);
  },
  onManageProviders: () => openProvidersModal(),
  onRequestCommands: () => {
    void requestProviderCommands();
  },
  onPermission: (item: TranscriptItem, optionId: string | null, label: string) => {
    void answerPermission(item, optionId, label);
  },
  onOpenPlan: () => {
    state.modeView = "plan";
    notify();
  },
  onImplementPlan: (approved: boolean) => {
    void handlePlanDecision(approved);
  },
  diff: diffCallbacks,
};

function renderShell(): void {
  const prevEditorFocus = document.activeElement?.closest(".cm-editor") !== null;
  const activeEl = document.activeElement as HTMLTextAreaElement | null;
  const prevComposerFocus = activeEl?.id === "agent-composer-input";
  const prevComposerPos = prevComposerFocus ? activeEl.selectionStart : null;
  const prevSidebarW = document.documentElement.style.getPropertyValue("--sidebar-w");
  const prevInspectorW = document.documentElement.style.getPropertyValue("--inspector-w");
  if (prevSidebarW) document.documentElement.style.setProperty("--sidebar-w", prevSidebarW);
  if (prevInspectorW) document.documentElement.style.setProperty("--inspector-w", prevInspectorW);

  // Detach CodeMirror host before rebuilding DOM so view state and undo history survive.
  if (editorHost?.parentElement && root.contains(editorHost)) {
    editorHost.parentElement.removeChild(editorHost);
  }

  const shell = document.createElement("div");
  shell.className = "shell";

  const sidebar = renderSidebar({
    onOpenFolder: () => void pickAndLoadWorkspace(),
    onToggleDir: (path) => void toggleDir(path),
    onOpenFile: (path) => void openFile(path),
    onCreateFile: (dir) => void createNewFile(dir),
    onNewConversation: () => createAndFocusConversation(),
    onNewGroup: () => createNewGroup(),
    onSelectConversation: (id) => {
      state.activeConversationId = id;
      const conv = activeConversation();
      conv.unread = false;
      state.inspectorOpen = true;
      state.inspectorMode = "agent";
      notify();
    },
  });

  const leftResize = makeColResizer("sidebar");

  const mainSplit = document.createElement("div");
  mainSplit.className = "main-split";

  const centerCol = document.createElement("div");
  centerCol.className = "center-col";
  centerCol.append(renderJumpBar());
  centerCol.append(
    renderTabBar({
      onSelectTab: (path) => {
        state.activeTabPath = path;
        state.modeView = "code";
        const tab = state.tabs.find((t) => t.path === path);
        if (tab) ensureEditor().open(tab.path, tab.content);
        notify();
      },
      onCloseTab: (path) => closeTab(path),
    }),
  );

  const stage = document.createElement("div");
  stage.className = "editor-stage";

  if (state.modeView === "diff") {
    stage.append(renderDiffReviewPane());
  } else if (state.modeView === "plan") {
    stage.append(renderPlanPane({
      onSavePlan: () => void savePlanArtifact(),
      onImplementPlan: (ok) => void handlePlanDecision(ok),
    }));
  } else {
    const pane = document.createElement("div");
    pane.className = "editor-pane";
    if (lastFileError && !state.activeTabPath) {
      const errBox = document.createElement("div");
      errBox.className = "editor-error";
      const title = document.createElement("div");
      title.className = "editor-error-title";
      title.textContent = "Unable to Open File";
      const pathEl = document.createElement("div");
      pathEl.className = "editor-error-path";
      pathEl.textContent = lastFileError.path;
      const msgEl = document.createElement("div");
      msgEl.className = "editor-error-msg";
      msgEl.textContent = lastFileError.message;
      errBox.append(title, pathEl, msgEl);
      pane.append(errBox);
    } else if (state.activeTabPath) {
      const ed = ensureEditor();
      const tab = state.tabs.find((t) => t.path === state.activeTabPath);
      if (tab && ed.getPath() !== tab.path) {
        ed.open(tab.path, tab.content);
      }
      pane.append(editorHost!);
      requestAnimationFrame(() => ed.refreshMeasure());
    } else {
      pane.append(renderWelcome());
    }
    stage.append(pane);
  }

  centerCol.append(stage);

  const termResize = makeRowResizer();
  centerCol.append(termResize);
  centerCol.append(renderTerminalDrawer());

  const rightResize = makeColResizer("inspector");
  const inspector = renderInspector({
    agent: agentCallbacks,
    onOpenAppearance: () => toolbarActions.onOpenAppearance(),
    onOpenProviders: () => openProvidersModal(),
  });

  mainSplit.append(sidebar, leftResize, centerCol, rightResize, inspector);
  shell.append(renderToolbar(toolbarActions), mainSplit, renderStatusBar(statusBarCallbacks));

  root.innerHTML = "";
  root.append(shell);

  if (prevEditorFocus && state.modeView === "code" && state.activeTabPath) {
    codeEditor?.focus();
  } else if (prevComposerFocus) {
    const next = document.getElementById("agent-composer-input") as HTMLTextAreaElement | null;
    if (next) {
      next.focus();
      if (prevComposerPos !== null) next.setSelectionRange(prevComposerPos, prevComposerPos);
    }
  }
}

function renderChromeOnly(): void {
  const existingTabs = document.querySelector(".tabbar");
  if (existingTabs) {
    existingTabs.replaceWith(
      renderTabBar({
        onSelectTab: (path) => {
          state.activeTabPath = path;
          state.modeView = "code";
          const tab = state.tabs.find((t) => t.path === path);
          if (tab) ensureEditor().open(tab.path, tab.content);
          notify();
        },
        onCloseTab: (path) => closeTab(path),
      }),
    );
  }
}

function renderWelcome(): HTMLElement {
  const el = document.createElement("div");
  el.className = "editor-welcome";

  const title = document.createElement("div");
  title.className = "welcome-title";
  title.textContent = "No Editor";

  const links = document.createElement("div");
  links.className = "welcome-links";

  const openBtn = document.createElement("button");
  openBtn.className = "quiet-link";
  openBtn.textContent = "Open Folder…";
  openBtn.onclick = () => void pickAndLoadWorkspace();

  const sep = document.createElement("span");
  sep.className = "welcome-sep";
  sep.textContent = "·";

  const chatBtn = document.createElement("button");
  chatBtn.className = "quiet-link";
  chatBtn.textContent = "New Conversation";
  chatBtn.onclick = () => createAndFocusConversation();

  links.append(openBtn, sep, chatBtn);
  el.append(title, links);
  return el;
}

function renderDiffReviewPane(): HTMLElement {
  const pane = document.createElement("div");
  pane.className = "editor-pane";
  pane.style.overflowY = "auto";
  pane.style.padding = "16px 20px";
  pane.style.gap = "10px";

  const conv = activeConversation();
  const diffs = conv.items.filter((i) => i.kind === "diff");
  if (diffs.length === 0) {
    const empty = document.createElement("div");
    empty.className = "editor-welcome";
    empty.innerHTML = `<p>No proposed or applied diffs in this conversation yet.</p>`;
    pane.append(empty);
    return pane;
  }

  for (const item of diffs) {
    pane.append(renderDiffCard(item, diffCallbacks));
  }
  return pane;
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
      (target === "sidebar" ? 244 : 332);

    const onMove = (ev: MouseEvent) => {
      const delta = target === "sidebar" ? ev.clientX - startX : startX - ev.clientX;
      const min = target === "sidebar" ? 184 : 248;
      const max = target === "sidebar" ? 420 : 640;
      const next = Math.max(min, Math.min(max, startW + delta));
      document.documentElement.style.setProperty(cssVar, `${next}px`);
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

function makeRowResizer(): HTMLElement {
  const handle = document.createElement("div");
  handle.className = "terminal-resize" + (state.terminalOpen ? "" : " hidden");
  handle.onmousedown = (e) => {
    e.preventDefault();
    handle.classList.add("dragging");
    const startY = e.clientY;
    const startH =
      parseInt(getComputedStyle(document.documentElement).getPropertyValue("--terminal-h"), 10) || 188;

    const onMove = (ev: MouseEvent) => {
      const next = Math.max(104, Math.min(440, startH + (startY - ev.clientY)));
      document.documentElement.style.setProperty("--terminal-h", `${next}px`);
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
  state.tabs = [];
  state.activeTabPath = null;
  state.taskStatus = "Ready";
  shellStartedFor = null;
  await api.saveConfig(state.config).catch(() => {});
  await refreshDir(folder);
  await refreshGit(folder);
  notify();
}

async function refreshDir(path: string): Promise<void> {
  try {
    state.tree[path] = await api.listDir(path);
  } catch (err) {
    state.lastError = String(err);
  }
}

async function refreshGit(cwd: string): Promise<void> {
  try {
    state.git = await api.gitInfo(cwd);
  } catch {
    state.git = { current: "", branches: [], dirty: false };
  }
}

async function checkoutBranch(branch: string): Promise<void> {
  if (!state.workspace) return;
  try {
    state.git = await api.gitCheckout(state.workspace, branch);
    state.taskStatus = `Switched to ${branch}`;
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
  if (!state.tree[path]) {
    await refreshDir(path);
  }
  notify();
}

async function openFile(path: string, recordHistory = true): Promise<void> {
  const resolved = resolveWorkspacePath(state.workspace, path);
  const existing = state.tabs.find((t) => t.path === resolved);
  if (existing) {
    state.activeTabPath = existing.path;
    state.modeView = "code";
    ensureEditor().open(existing.path, existing.content);
    if (recordHistory) pushHistory(existing.path);
    notify();
    return;
  }

  try {
    const content = await api.readFile(resolved);
    lastFileError = null;
    state.tabs.push({
      path: resolved,
      name: basename(resolved),
      content,
      savedContent: content,
      dirty: false,
    });
    state.activeTabPath = resolved;
    state.modeView = "code";
    ensureEditor().open(resolved, content);
    if (recordHistory) pushHistory(resolved);
    notify();
  } catch (err) {
    lastFileError = { path: resolved, message: String(err) };
    state.activeTabPath = null;
    state.taskStatus = `Open failed: ${String(err).slice(0, 48)}`;
    notify();
  }
}

function pushHistory(path: string): void {
  if (state.navHistory[state.navIndex] === path) return;
  state.navHistory = state.navHistory.slice(0, state.navIndex + 1);
  state.navHistory.push(path);
  state.navIndex = state.navHistory.length - 1;
}

function closeTab(path: string): void {
  const idx = state.tabs.findIndex((t) => t.path === path);
  if (idx < 0) return;
  state.tabs.splice(idx, 1);
  if (state.activeTabPath === path) {
    const next = state.tabs[Math.max(0, idx - 1)];
    state.activeTabPath = next?.path ?? null;
    if (next) ensureEditor().open(next.path, next.content);
  }
  notify();
}

async function saveActiveTab(): Promise<void> {
  const tab = state.tabs.find((t) => t.path === state.activeTabPath);
  if (!tab) return;
  const content = codeEditor ? codeEditor.getContent() : tab.content;
  try {
    await api.writeFile(tab.path, content);
    tab.content = content;
    tab.savedContent = content;
    tab.dirty = false;
    state.taskStatus = `Saved ${tab.name}`;
    if (state.workspace) void refreshGit(state.workspace);
    notify();
  } catch (err) {
    state.taskStatus = String(err).slice(0, 60);
    notify();
  }
}

async function createNewFile(parentDir: string): Promise<void> {
  const name = window.prompt("New file name (relative to selected folder):");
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

async function savePlanArtifact(): Promise<void> {
  if (!state.workspace) return;
  const conv = activeConversation();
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

async function runProjectTask(): Promise<void> {
  if (!state.workspace) return;
  state.taskRunning = true;
  state.taskStatus = `Running ${state.config.runCommand}`;
  state.terminalLines.push({
    stream: "status",
    data: `$ ${state.config.runCommand}`,
    source: "task",
  });
  notify();
  try {
    await api.runTask(state.workspace, state.config.runCommand);
  } catch (err) {
    state.taskRunning = false;
    state.taskStatus = String(err).slice(0, 60);
    state.terminalLines.push({ stream: "stderr", data: String(err), source: "task" });
    notify();
  }
}

async function toggleTerminal(): Promise<void> {
  state.terminalOpen = !state.terminalOpen;
  if (state.terminalOpen && state.workspace && shellStartedFor !== state.workspace) {
    try {
      await api.terminalStart(state.workspace);
      shellStartedFor = state.workspace;
    } catch (err) {
      state.terminalLines.push({ stream: "stderr", data: String(err), source: "shell" });
    }
  }
  notify();
}

function createAndFocusConversation(): void {
  const conv = createConversation(state.config.activeProviderId, "New Conversation");
  state.conversations.unshift(conv);
  state.activeConversationId = conv.id;
  state.sidebarMode = "assistant";
  state.sidebarOpen = true;
  state.inspectorOpen = true;
  state.inspectorMode = "agent";
  notify();
  requestAnimationFrame(() => document.getElementById("agent-composer-input")?.focus());
}

function createNewGroup(): void {
  const name = window.prompt("Group name:");
  if (!name?.trim()) return;
  const conv = createConversation(state.config.activeProviderId, "New Conversation", name.trim());
  state.conversations.unshift(conv);
  state.activeConversationId = conv.id;
  notify();
}

async function switchProvider(providerId: string): Promise<void> {
  if (state.config.activeProviderId === providerId) return;
  closeAnyPopover();
  state.config.activeProviderId = providerId;
  activeConversation().providerId = providerId;
  state.commandsLoadingProviderId = null;
  await api.saveConfig(state.config).catch(() => {});
  await api.agentSwitchProvider().catch(() => {});
  notify();
  void requestProviderCommands();
}

async function requestProviderCommands(): Promise<void> {
  const provider = state.config.providers.find((p) => p.id === state.config.activeProviderId);
  if (!provider || provider.kind !== "acp") return;
  if (state.commandsLoadingProviderId === provider.id) return;

  const conv = activeConversation();
  state.commandsLoadingProviderId = provider.id;
  refreshSlashMenu();

  try {
    const cmds = await api.agentListCommands(conv.id, provider.id, state.workspace ?? ".");
    // Only cache non-empty results here; an empty list may be followed shortly by an async
    // `available_commands_update` notification from the ACP agent.
    if (cmds.length > 0 || !(provider.id in state.commandsByProvider)) {
      if (cmds.length > 0) {
        state.commandsByProvider[provider.id] = cmds;
      }
    }
  } catch {
    // Keep any previously cached commands; user can still use /plan or retry.
  } finally {
    if (state.commandsLoadingProviderId === provider.id) {
      state.commandsLoadingProviderId = null;
    }
    refreshSlashMenu();
  }
}

async function sendAgentPrompt(prompt: string): Promise<void> {
  const conv = activeConversation();
  const isPlan = prompt.startsWith("/plan");
  if (conv.items.length === 0) {
    conv.title = prompt.length > 42 ? `${prompt.slice(0, 42)}…` : prompt;
  }

  const history = conv.items
    .filter((i) => i.kind === "user" || i.kind === "assistant")
    .map((i) => ({
      role: i.kind === "user" ? "user" : "assistant",
      content: i.text ?? "",
    }))
    .slice(-16);

  conv.items.push({
    id: crypto.randomUUID(),
    kind: "user",
    text: prompt,
  });

  if (isPlan) {
    pendingPlanPromptConv.add(conv.id);
    conv.planApproved = null;
    conv.planTitle = "Implementation Plan";
    state.modeView = "plan";
  }

  conv.status = "connecting";
  conv.statusDetail = "Connecting";
  state.inspectorOpen = true;
  state.inspectorMode = "agent";
  notify();

  const activeTab = state.tabs.find((t) => t.path === state.activeTabPath);
  try {
    await api.agentSendPrompt({
      conversationId: conv.id,
      providerId: state.config.activeProviderId,
      cwd: state.workspace ?? ".",
      prompt,
      history,
      activeFilePath: activeTab?.path ?? null,
      activeFileContent: activeTab?.content ?? null,
    });
  } catch (err) {
    conv.status = "error";
    conv.statusDetail = "Failed";
    conv.items.push({
      id: crypto.randomUUID(),
      kind: "error",
      text: String(err),
    });
    notify();
  }
}

async function stopAgent(): Promise<void> {
  const conv = activeConversation();
  await api.agentStop(conv.id, state.config.activeProviderId).catch(() => {});
  conv.status = "idle";
  conv.statusDetail = "Stopped";
  notify();
}

async function handlePlanDecision(approved: boolean): Promise<void> {
  const conv = activeConversation();
  conv.planApproved = approved;
  if (!approved) {
    notify();
    return;
  }
  const prompt = `Implement the following approved plan carefully:\n\n${conv.planMarkdown}`;
  await sendAgentPrompt(prompt);
}

async function answerPermission(
  item: TranscriptItem,
  optionId: string | null,
  label: string,
): Promise<void> {
  if (!item.requestId) return;
  item.resolvedLabel = label;
  const conv = activeConversation();
  conv.status = "streaming";
  conv.statusDetail = "Working";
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
    const tab = state.tabs.find((t) => t.path === resolved);
    if (tab) {
      tab.content = item.newContent ?? "";
      tab.savedContent = tab.content;
      tab.dirty = false;
      codeEditor?.replaceContent(resolved, tab.content);
    }
    if (state.workspace) void refreshDir(state.workspace);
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
      const tab = state.tabs.find((t) => t.path === resolved);
      if (tab) {
        tab.content = item.oldContent ?? "";
        tab.savedContent = tab.content;
        tab.dirty = false;
        codeEditor?.replaceContent(resolved, tab.content);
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
  let conv = state.conversations.find((c) => c.id === ev.conversationId);
  if (!conv) conv = activeConversation();
  const isBackground = conv.id !== state.activeConversationId;

  switch (ev.type) {
    case "available_commands": {
      state.commandsByProvider[ev.providerId] = ev.commands;
      if (state.commandsLoadingProviderId === ev.providerId) {
        state.commandsLoadingProviderId = null;
      }
      refreshSlashMenu();
      break;
    }
    case "status": {
      conv.status =
        ev.state === "streaming" || ev.state === "connecting" || ev.state === "waiting_permission" || ev.state === "error"
          ? ev.state
          : "idle";
      conv.statusDetail = ev.detail;
      notify();
      break;
    }
    case "text_delta": {
      const msg = getOrCreateAssistantMsg(conv);
      msg.text = (msg.text ?? "") + ev.text;
      if (isBackground) conv.unread = true;
      if (!isBackground && patchStreamingAssistantItem(msg)) {
        return;
      }
      notify();
      break;
    }
    case "thought_delta": {
      const msg = getOrCreateAssistantMsg(conv);
      msg.thought = (msg.thought ?? "") + ev.text;
      if (!isBackground && patchStreamingAssistantItem(msg)) {
        return;
      }
      notify();
      break;
    }
    case "plan_update": {
      conv.planTitle = ev.title || "Implementation Plan";
      conv.planMarkdown = ev.markdown;
      conv.planApproved = null;
      conv.items.push({
        id: crypto.randomUUID(),
        kind: "plan_ref",
        title: conv.planTitle,
      });
      if (!isBackground) state.modeView = "plan";
      else conv.unread = true;
      notify();
      break;
    }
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
        });
      }
      conv.statusDetail = ev.title;
      notify();
      break;
    }
    case "diff": {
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
      if (ev.applied) {
        const resolved = resolveWorkspacePath(state.workspace, ev.path);
        const tab = state.tabs.find((t) => t.path === resolved);
        if (tab) {
          tab.content = ev.newContent;
          tab.savedContent = ev.newContent;
          tab.dirty = false;
          codeEditor?.replaceContent(resolved, ev.newContent);
        }
      }
      if (isBackground) conv.unread = true;
      notify();
      break;
    }
    case "permission_request": {
      conv.status = "waiting_permission";
      conv.statusDetail = "Needs approval";
      conv.items.push({
        id: crypto.randomUUID(),
        kind: "permission",
        requestId: ev.requestId,
        toolId: ev.toolCallId,
        title: ev.title,
        detail: ev.detail,
        options: ev.options,
      });
      if (isBackground) conv.unread = true;
      notify();
      break;
    }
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
          conv.items.push({
            id: crypto.randomUUID(),
            kind: "plan_ref",
            title: conv.planTitle,
          });
          if (!isBackground) state.modeView = "plan";
        }
        const fileBlocks = extractFileBlocks(msg.text);
        for (const blk of fileBlocks) {
          void queueExtractedDiff(conv.id, blk.path, blk.content);
        }
      }
      notify();
      break;
    }
    case "error": {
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
      if (isBackground) conv.unread = true;
      notify();
      break;
    }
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
  notify();
}

function getOrCreateAssistantMsg(conv: ReturnType<typeof activeConversation>): TranscriptItem {
  const existingId = activeAssistantMsgId[conv.id];
  if (existingId) {
    const found = conv.items.find((i) => i.id === existingId);
    if (found) return found;
  }
  const msg: TranscriptItem = {
    id: crypto.randomUUID(),
    kind: "assistant",
    text: "",
  };
  activeAssistantMsgId[conv.id] = msg.id;
  conv.items.push(msg);
  return msg;
}

function wireShortcuts(): void {
  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
      e.preventDefault();
      state.sidebarOpen = !state.sidebarOpen;
      notify();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "i") {
      e.preventDefault();
      state.inspectorOpen = !state.inspectorOpen;
      notify();
    } else if ((e.ctrlKey || e.metaKey) && e.key === "`") {
      e.preventDefault();
      void toggleTerminal();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o") {
      e.preventDefault();
      void pickAndLoadWorkspace();
    } else if ((e.ctrlKey || e.metaKey) && e.key === ",") {
      e.preventDefault();
      toolbarActions.onOpenAppearance();
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "p") {
      e.preventDefault();
      openQuickOpenModal();
    } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "f") {
      e.preventDefault();
      state.sidebarOpen = true;
      state.sidebarMode = "files";
      notify();
      requestAnimationFrame(() => {
        const input = document.querySelector<HTMLInputElement>(".filter-pill input");
        input?.focus();
      });
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
      e.preventDefault();
      void saveActiveTab();
    } else if (e.key === "Escape") {
      closeAnyPopover();
    }
  });

  window.addEventListener("click", () => {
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
  input.placeholder = allFiles.length > 0 ? "Jump to file..." : "Open a workspace folder first...";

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
      btn.className = "quick-open-item" + (idx === activeIdx ? " active" : "");
      const name = basename(fullPath);
      const rel =
        state.workspace && fullPath.toLowerCase().startsWith(state.workspace.toLowerCase())
          ? fullPath.slice(state.workspace.length).replace(/^[\\/]+/, "")
          : fullPath;
      btn.innerHTML = `${fileIcon(name)}<span>${name}</span><span class="quick-open-path">${rel}</span>`;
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
    } else if (ev.key === "ArrowDown") {
      ev.preventDefault();
      if (filtered.length > 0) {
        activeIdx = (activeIdx + 1) % filtered.length;
        renderList();
      }
    } else if (ev.key === "ArrowUp") {
      ev.preventDefault();
      if (filtered.length > 0) {
        activeIdx = (activeIdx - 1 + filtered.length) % filtered.length;
        renderList();
      }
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

async function bootstrap(): Promise<void> {
  subscribe(renderShell);
  wireShortcuts();

  try {
    state.config = await api.getConfig();
    if (state.config.providers.length > 0 && !state.config.activeProviderId) {
      state.config.activeProviderId = state.config.providers[0].id;
    }
    activeConversation().providerId = state.config.activeProviderId;
  } catch {
    // Keep defaults if config fails to load.
  }

  applyAppearanceVars();
  renderShell();

  await api.onAgentEvent(handleAgentEvent).catch(() => {});
  await api
    .onTerminalEvent((ev) => {
      state.terminalLines.push(ev);
      if (state.terminalLines.length > 800) {
        state.terminalLines.splice(0, state.terminalLines.length - 800);
      }
      if (ev.source === "task") {
        if (ev.stream === "exit") {
          state.taskRunning = false;
          state.taskStatus = ev.code === 0 ? "Build succeeded" : `Exited (${ev.code ?? -1})`;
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
      appendTerminalLine(ev);
    })
    .catch(() => {});

  if (state.config.recentWorkspace) {
    await loadWorkspace(state.config.recentWorkspace);
  }
}

void bootstrap();
