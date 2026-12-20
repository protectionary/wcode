import { resolveEffectiveColors, SYNTAX_TOKEN_LABELS } from "./theme";
import type {
  AppConfig,
  AppState,
  BookmarkItem,
  BreakpointItem,
  ColorSchemePref,
  Conversation,
  DiagnosticItem,
  EditorPaneState,
  OpenFileBuffer,
  SplitNode,
  TabItem,
  TerminalEvent,
} from "./types";

const DEFAULT_MONO = '"SF Mono", "Cascadia Code", "JetBrains Mono", Consolas, monospace';
const DEFAULT_PROSE = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable Text", "Segoe UI", sans-serif';

export const DEFAULT_TOOLBAR_ORDER = [
  "left_sidebar_toggle",
  "run_stop",
  "history",
  "title_activity",
  "spacer",
  "new_conversation",
  "scheme",
  "spacer",
  "issues",
  "mode_chooser",
  "inspector_toggle",
];

export const DEFAULT_CONFIG: AppConfig = {
  providers: [
    {
      id: "acp-agy",
      name: "Antigravity (ACP)",
      kind: "acp",
      command: "agy",
      args: ["acp"],
      env: {},
      baseUrl: "",
      model: "",
      apiKey: "",
      apiKeyEnv: "",
    },
    {
      id: "openai-local",
      name: "Local OpenAI-Compatible",
      kind: "openai",
      command: "",
      args: [],
      env: {},
      baseUrl: "http://localhost:11434/v1",
      model: "llama3.2",
      apiKey: "",
      apiKeyEnv: "OPENAI_API_KEY",
    },
    {
      id: "gemini-api",
      name: "Gemini REST",
      kind: "gemini",
      command: "",
      args: [],
      env: {},
      baseUrl: "https://generativelanguage.googleapis.com/v1beta",
      model: "gemini-2.5-flash",
      apiKey: "",
      apiKeyEnv: "GEMINI_API_KEY",
    },
  ],
  activeProviderId: "acp-agy",
  appearance: {
    themePreset: "xcode",
    colorScheme: "dark",
    textIntensity: 0.85,
    backgroundIntensity: 0.92,
    fgColorOverride: null,
    bgColorOverride: null,
    bgGradient: false,
    tokenOverrides: {},
    glassMode: "acrylic",
    fontFamily: DEFAULT_MONO,
    fontSize: 13,
    lineHeight: 1.5,
    proseFontFamily: DEFAULT_PROSE,
    proseFontSize: 13,
    consoleFontFamily: DEFAULT_MONO,
    consoleFontSize: 12,
    ligatures: true,
    quietDiagnostics: true,
    lineWrapping: false,
    autoOpenDebug: true,
  },
  toolbarItems: [...DEFAULT_TOOLBAR_ORDER],
  recentWorkspace: null,
  workspaceThemes: {},
  runCommand: "npm run build",
};

export function normalizeConfig(raw: Partial<AppConfig>): AppConfig {
  const base = structuredClone(DEFAULT_CONFIG);
  const app = { ...base.appearance, ...(raw.appearance ?? {}) };
  if (!app.tokenOverrides) app.tokenOverrides = {};
  if (!app.colorScheme) {
    const legacy = loadLegacyScheme();
    app.colorScheme = legacy ?? "dark";
  }
  const knownIds = new Set([
    "left_sidebar_toggle",
    "run_stop",
    "history",
    "title_activity",
    "spacer",
    "new_conversation",
    "scheme",
    "issues",
    "mode_chooser",
    "editor_options",
    "inspector_toggle",
    "debug_toggle",
  ]);
  const incoming = Array.isArray(raw.toolbarItems) ? raw.toolbarItems : [];
  const hasNewIds = incoming.some((id) => id === "left_sidebar_toggle" || id === "editor_options");
  const toolbarItems =
    incoming.length > 0 && hasNewIds
      ? incoming.filter((id) => knownIds.has(id))
      : [...DEFAULT_TOOLBAR_ORDER];
  return {
    ...base,
    ...raw,
    providers: raw.providers && raw.providers.length > 0 ? raw.providers : base.providers,
    activeProviderId: raw.activeProviderId || base.activeProviderId,
    appearance: app,
    toolbarItems,
    workspaceThemes: raw.workspaceThemes ?? {},
    runCommand: raw.runCommand || base.runCommand,
  };
}

export function createConversation(
  providerId: string,
  title = "New Conversation",
  group = "Active",
): Conversation {
  return {
    id: crypto.randomUUID(),
    title,
    group,
    providerId,
    status: "idle",
    statusDetail: "",
    unread: false,
    archived: false,
    createdAt: Date.now(),
    items: [],
    planTitle: "Implementation Plan",
    planMarkdown: "",
    planApproved: null,
    planAnnotations: [],
    artifactTab: "changes",
    draft: "",
    planEditMode: false,
    canvasRatio: 0.52,
  };
}

const BOOKMARKS_KEY = "wcode:bookmarks";
const BREAKPOINTS_KEY = "wcode:breakpoints";
const SCHEME_KEY = "wcode:color-scheme";

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function saveJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage limits
  }
}

function loadLegacyScheme(): ColorSchemePref | null {
  try {
    const saved = window.localStorage.getItem(SCHEME_KEY);
    if (saved === "light" || saved === "dark" || saved === "system") return saved;
  } catch {
    // ignore
  }
  return null;
}

const initialConv = createConversation(DEFAULT_CONFIG.activeProviderId, "New Conversation");
const initialPaneId = "pane-root";

export const state: AppState = {
  config: structuredClone(DEFAULT_CONFIG),
  workspace: null,
  tree: {},
  expandedDirs: new Set(),
  selectedPath: null,
  showIgnoredFiles: false,

  sidebarOpen: true,
  sidebarMode: "navigators",
  navigatorTab: "project",
  sidebarFilter: "",

  inspectorOpen: true,
  inspectorTab: "file",

  editorMode: "canvas",
  splitRoot: { type: "pane", paneId: initialPaneId },
  panes: {
    [initialPaneId]: { id: initialPaneId, tabs: [], activeTabId: null },
  },
  activePaneId: initialPaneId,
  fileBuffers: {},
  navHistory: [],
  navIndex: -1,

  conversations: [initialConv],
  activeConversationId: initialConv.id,
  collapsedGroups: new Set(),
  selectedConversationIds: new Set(),
  renamingConversationId: null,
  showArchivedConversations: false,

  debugOpen: false,
  debugFilterLevel: "all",
  debugFilterOrigin: "all",
  terminalLines: [],
  taskRunning: false,
  taskStatus: "",
  taskExitCode: null,
  taskStartedAt: null,

  git: { current: "", branches: [], dirty: false },
  gitStatus: { current: "", dirty: false, entries: [] },
  fileHistory: {},
  gitDiffText: "",

  cursor: { line: 1, col: 1 },
  selectionInfo: { chars: 0, lines: 0, text: "" },
  liveDiagnostics: [],
  buildDiagnostics: [],
  diagnosticsEscalated: false,

  findQuery: "",
  findRegex: false,
  findCaseSensitive: false,
  findResults: [],
  findSearching: false,

  bookmarks: loadJson<BookmarkItem[]>(BOOKMARKS_KEY, []),
  breakpoints: loadJson<BreakpointItem[]>(BREAKPOINTS_KEY, []),
  reports: [],
  selectedReportId: null,
  testFiles: [],

  lastError: null,
  commandsByProvider: {},
  commandsLoadingProviderId: null,
  windowFocused: true,
};

type Listener = () => void;
const listeners = new Set<Listener>();

export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function notify(): void {
  for (const fn of listeners) fn();
}

export function persistBookmarks(): void {
  saveJson(BOOKMARKS_KEY, state.bookmarks);
}

export function persistBreakpoints(): void {
  saveJson(BREAKPOINTS_KEY, state.breakpoints);
}

export function activeConversation(): Conversation {
  const found = state.conversations.find((c) => c.id === state.activeConversationId);
  if (found) return found;
  const fallback = state.conversations[0] ?? createConversation(state.config.activeProviderId);
  if (state.conversations.length === 0) state.conversations.push(fallback);
  state.activeConversationId = fallback.id;
  return fallback;
}

export function activeProvider() {
  return (
    state.config.providers.find((p) => p.id === state.config.activeProviderId) ??
    state.config.providers[0]
  );
}

export function activePane(): EditorPaneState {
  const p = state.panes[state.activePaneId];
  if (p) return p;
  const firstId = Object.keys(state.panes)[0];
  if (firstId) {
    state.activePaneId = firstId;
    return state.panes[firstId];
  }
  const created: EditorPaneState = { id: initialPaneId, tabs: [], activeTabId: null };
  state.panes[initialPaneId] = created;
  state.splitRoot = { type: "pane", paneId: initialPaneId };
  state.activePaneId = initialPaneId;
  return created;
}

export function activeTab(): TabItem | null {
  const p = activePane();
  return p.tabs.find((t) => t.id === p.activeTabId) ?? null;
}

export function activeFileBuffer(): OpenFileBuffer | null {
  const tab = activeTab();
  if (!tab || tab.kind !== "file") return null;
  return state.fileBuffers[tab.path] ?? null;
}

export function getAllPaneIds(node: SplitNode = state.splitRoot): string[] {
  if (node.type === "pane") return [node.paneId];
  return [...getAllPaneIds(node.first), ...getAllPaneIds(node.second)];
}

export function openTabInPane(paneId: string, tab: TabItem): void {
  const pane = state.panes[paneId] ?? activePane();
  const existing = pane.tabs.find((t) =>
    tab.kind === "file"
      ? t.kind === "file" && t.path === tab.path
      : t.kind === "conversation" && t.conversationId === tab.conversationId,
  );
  if (existing) {
    pane.activeTabId = existing.id;
  } else {
    const pinnedCount = pane.tabs.filter((t) => t.pinned).length;
    pane.tabs.splice(tab.pinned ? pinnedCount : pane.tabs.length, 0, tab);
    pane.activeTabId = tab.id;
  }
  state.activePaneId = pane.id;
  if (tab.kind === "conversation") {
    state.activeConversationId = tab.conversationId;
    const conv = state.conversations.find((c) => c.id === tab.conversationId);
    if (conv) conv.unread = false;
  }
}

export function splitPaneWithNode(
  targetPaneId: string,
  direction: "horizontal" | "vertical",
  initialTab?: TabItem,
): string {
  const newPaneId = `pane-${crypto.randomUUID().slice(0, 8)}`;
  state.panes[newPaneId] = {
    id: newPaneId,
    tabs: initialTab ? [initialTab] : [],
    activeTabId: initialTab ? initialTab.id : null,
  };

  const replace = (node: SplitNode): SplitNode => {
    if (node.type === "pane") {
      if (node.paneId !== targetPaneId) return node;
      return {
        type: "split",
        id: `split-${crypto.randomUUID().slice(0, 8)}`,
        direction,
        ratio: 0.5,
        first: node,
        second: { type: "pane", paneId: newPaneId },
      };
    }
    return { ...node, first: replace(node.first), second: replace(node.second) };
  };

  state.splitRoot = replace(state.splitRoot);
  state.activePaneId = newPaneId;
  if (initialTab?.kind === "conversation") {
    state.activeConversationId = initialTab.conversationId;
  }
  return newPaneId;
}

export function closePane(paneId: string): void {
  const all = getAllPaneIds();
  if (all.length <= 1) {
    const only = state.panes[paneId];
    if (only) {
      only.tabs = [];
      only.activeTabId = null;
    }
    return;
  }
  const prune = (node: SplitNode): SplitNode | null => {
    if (node.type === "pane") {
      return node.paneId === paneId ? null : node;
    }
    const left = prune(node.first);
    const right = prune(node.second);
    if (!left) return right;
    if (!right) return left;
    return { ...node, first: left, second: right };
  };
  const next = prune(state.splitRoot);
  if (next) {
    state.splitRoot = next;
    delete state.panes[paneId];
    if (!state.panes[state.activePaneId]) {
      state.activePaneId = getAllPaneIds(next)[0];
    }
  }
}

export function closeTabInPane(paneId: string, tabId: string): void {
  const pane = state.panes[paneId];
  if (!pane) return;
  const idx = pane.tabs.findIndex((t) => t.id === tabId);
  if (idx < 0) return;
  pane.tabs.splice(idx, 1);
  if (pane.activeTabId === tabId) {
    const next = pane.tabs[Math.max(0, idx - 1)] ?? null;
    pane.activeTabId = next ? next.id : null;
  }
  if (pane.tabs.length === 0 && getAllPaneIds().length > 1) {
    closePane(paneId);
  }
}

export function togglePinTab(paneId: string, tabId: string): void {
  const pane = state.panes[paneId];
  if (!pane) return;
  const idx = pane.tabs.findIndex((t) => t.id === tabId);
  if (idx < 0) return;
  const [tab] = pane.tabs.splice(idx, 1);
  tab.pinned = !tab.pinned;
  const pinnedCount = pane.tabs.filter((t) => t.pinned).length;
  pane.tabs.splice(tab.pinned ? pinnedCount : pane.tabs.length, 0, tab);
}

export function cycleTabInActivePane(delta: 1 | -1): void {
  const pane = activePane();
  if (pane.tabs.length < 2) return;
  const idx = Math.max(0, pane.tabs.findIndex((t) => t.id === pane.activeTabId));
  const next = pane.tabs[(idx + delta + pane.tabs.length) % pane.tabs.length];
  pane.activeTabId = next.id;
  if (next.kind === "conversation") {
    state.activeConversationId = next.conversationId;
    const conv = state.conversations.find((c) => c.id === next.conversationId);
    if (conv) conv.unread = false;
  }
}

export function detectLineEnding(content: string): "LF" | "CRLF" | "CR" {
  if (content.includes("\r\n")) return "CRLF";
  if (content.includes("\r")) return "CR";
  return "LF";
}

export function defaultIndentForPath(path: string): number {
  const lower = path.toLowerCase();
  if (
    lower.endsWith(".rs") ||
    lower.endsWith(".py") ||
    lower.endsWith(".c") ||
    lower.endsWith(".cpp") ||
    lower.endsWith(".cc") ||
    lower.endsWith(".h") ||
    lower.endsWith(".hpp") ||
    lower.endsWith(".go")
  ) {
    return 4;
  }
  return 2;
}

export function basename(path: string): string {
  const parts = path.replace(/\\/g, "/").split("/");
  return parts[parts.length - 1] || path;
}

export function relativePath(workspace: string | null, fullPath: string): string {
  if (!workspace) return fullPath;
  const normWs = workspace.replace(/\\/g, "/").replace(/\/+$/, "");
  const normFull = fullPath.replace(/\\/g, "/");
  if (normFull.toLowerCase().startsWith(normWs.toLowerCase())) {
    return normFull.slice(normWs.length).replace(/^\/+/, "");
  }
  return fullPath;
}

export function dirname(path: string): string {
  const norm = path.replace(/\\/g, "/");
  const idx = norm.lastIndexOf("/");
  if (idx <= 0) return path;
  return path.slice(0, idx);
}

export function joinPath(base: string, name: string): string {
  const sep = base.includes("\\") ? "\\" : "/";
  const clean = base.replace(/[\\/]+$/, "");
  return `${clean}${sep}${name}`;
}

export function resolveWorkspacePath(workspace: string | null, rawPath: string): string {
  if (/^[a-zA-Z]:[\\/]/.test(rawPath) || rawPath.startsWith("/")) return rawPath;
  if (!workspace) return rawPath;
  return joinPath(workspace, rawPath.replace(/^\.[\\/]/, ""));
}

export function getResolvedColorScheme(): "dark" | "light" {
  const pref = state.config.appearance.colorScheme;
  if (pref === "light" || pref === "dark") return pref;
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: light)").matches) {
    return "light";
  }
  return "dark";
}

export function getColorScheme(): "dark" | "light" {
  return getResolvedColorScheme();
}

export function setColorSchemePref(pref: ColorSchemePref): void {
  state.config.appearance.colorScheme = pref;
  saveJson(SCHEME_KEY, pref);
  applyAppearanceVars();
  notify();
}

export function getEffectiveThemePreset(): string {
  if (state.workspace && state.config.workspaceThemes[state.workspace]) {
    return state.config.workspaceThemes[state.workspace];
  }
  return state.config.appearance.themePreset || "xcode";
}

export function applyAppearanceVars(): void {
  const { appearance } = state.config;
  const scheme = getResolvedColorScheme();
  const presetId = getEffectiveThemePreset();
  const colors = resolveEffectiveColors(appearance, scheme, presetId);
  const root = document.documentElement;

  root.setAttribute("data-color-scheme", scheme);
  root.setAttribute("data-theme", colors.presetId);
  root.classList.toggle("window-inactive", !state.windowFocused);

  root.style.setProperty("--bg-window", colors.editorBg);
  root.style.setProperty("--bg-editor", colors.editorBg);
  root.style.setProperty("--bg-editor-image", colors.editorBgImage);
  root.style.setProperty("--bg-sidebar", colors.sidebarBg);
  root.style.setProperty("--bg-inspector", colors.inspectorBg);
  root.style.setProperty("--bg-debug", colors.debugBg);
  root.style.setProperty("--bg-bar-solid", colors.barBg);
  root.style.setProperty("--fg-primary", colors.fgPrimary);
  root.style.setProperty("--fg-secondary", colors.fgSecondary);
  root.style.setProperty("--fg-dim", colors.fgDim);

  for (const { key } of SYNTAX_TOKEN_LABELS) {
    root.style.setProperty(`--syn-${key}`, colors.syntax[key]);
  }

  root.style.setProperty("--editor-font-family", appearance.fontFamily || DEFAULT_MONO);
  root.style.setProperty("--editor-font-size", `${appearance.fontSize || 13}px`);
  root.style.setProperty("--editor-line-height", String(appearance.lineHeight || 1.5));
  root.style.setProperty(
    "--editor-ligatures",
    appearance.ligatures ? '"liga" 1, "calt" 1' : '"liga" 0, "calt" 0',
  );
  root.style.setProperty("--prose-font-family", appearance.proseFontFamily || DEFAULT_PROSE);
  root.style.setProperty("--prose-font-size", `${appearance.proseFontSize || 13}px`);
  root.style.setProperty("--console-font-family", appearance.consoleFontFamily || DEFAULT_MONO);
  root.style.setProperty("--console-font-size", `${appearance.consoleFontSize || 12}px`);
}

export function allDiagnostics(): DiagnosticItem[] {
  return [...state.buildDiagnostics, ...state.liveDiagnostics];
}

export function parseBuildDiagnostics(lines: TerminalEvent[]): DiagnosticItem[] {
  const out: DiagnosticItem[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    if (line.source !== "task" || (line.stream !== "stdout" && line.stream !== "stderr")) continue;
    const text = line.data;
    const m1 = text.match(/([A-Za-z0-9_./\\-]+\.[A-Za-z0-9]+)\((\d+),(\d+)\):\s*(error|warning)\s*(.*)/i);
    const m2 = text.match(/([A-Za-z0-9_./\\-]+\.[A-Za-z0-9]+):(\d+):(\d+):\s*(error|warning)?:?\s*(.*)/i);
    const m3 = text.match(/-->\s*([A-Za-z0-9_./\\-]+\.[A-Za-z0-9]+):(\d+):(\d+)/);
    if (m1) {
      const path = resolveWorkspacePath(state.workspace, m1[1]);
      const key = `${path}:${m1[2]}:${m1[3]}:${m1[5]}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push({
          id: key,
          path,
          line: Number(m1[2]),
          col: Number(m1[3]),
          severity: m1[4].toLowerCase() === "warning" ? "warning" : "error",
          message: m1[5].trim() || text.trim(),
          source: "build",
        });
      }
    } else if (m2 && (m2[4] || line.stream === "stderr")) {
      const path = resolveWorkspacePath(state.workspace, m2[1]);
      const key = `${path}:${m2[2]}:${m2[3]}:${m2[5]}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push({
          id: key,
          path,
          line: Number(m2[2]),
          col: Number(m2[3]),
          severity: m2[4]?.toLowerCase() === "warning" ? "warning" : "error",
          message: m2[5].trim() || text.trim(),
          source: "build",
        });
      }
    } else if (m3) {
      const path = resolveWorkspacePath(state.workspace, m3[1]);
      const key = `${path}:${m3[2]}:${m3[3]}:rust`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push({
          id: key,
          path,
          line: Number(m3[2]),
          col: Number(m3[3]),
          severity: "error",
          message: text.trim(),
          source: "build",
        });
      }
    }
  }
  return out;
}
