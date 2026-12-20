import type { AppConfig, AppState, Conversation } from "./types";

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
    textIntensity: 0.85,
    backgroundIntensity: 0.92,
    glassMode: "acrylic",
    fontFamily: '"SF Mono", monospace',
    fontSize: 12,
    lineHeight: 1.5,
    ligatures: true,
    quietDiagnostics: true,
  },
  toolbarItems: [
    "nav_switch",
    "run_stop",
    "history",
    "title_activity",
    "spacer",
    "new_conversation",
    "scheme",
    "issues",
    "editor_actions",
    "mode_chooser",
    "inspector_toggle",
  ],
  recentWorkspace: null,
  runCommand: "npm run build",
};

export function createConversation(providerId: string, title = "New Conversation", group = "Active"): Conversation {
  return {
    id: crypto.randomUUID(),
    title,
    group,
    providerId,
    status: "idle",
    statusDetail: "",
    unread: false,
    createdAt: Date.now(),
    items: [],
    planTitle: "Implementation Plan",
    planMarkdown: "",
    planOpen: false,
    planApproved: null,
  };
}

const initialConv = createConversation(DEFAULT_CONFIG.activeProviderId, "Assistant");

export const state: AppState = {
  config: structuredClone(DEFAULT_CONFIG),
  workspace: null,
  tree: {},
  expandedDirs: new Set(),
  selectedPath: null,
  sidebarOpen: true,
  sidebarMode: "files",
  sidebarFilter: "",
  inspectorOpen: true,
  inspectorMode: "agent",
  modeView: "code",
  terminalOpen: false,
  terminalLines: [],
  taskRunning: false,
  taskStatus: "",
  tabs: [],
  activeTabPath: null,
  navHistory: [],
  navIndex: -1,
  conversations: [initialConv],
  activeConversationId: initialConv.id,
  collapsedGroups: new Set(),
  git: { current: "", branches: [], dirty: false },
  cursor: { line: 1, col: 1 },
  diagnostics: { errors: 0, warnings: 0 },
  planEditMode: false,
  lastError: null,
  commandsByProvider: {},
  commandsLoadingProviderId: null,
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

export function basename(path: string): string {
  const parts = path.replace(/\\/g, "/").split("/");
  return parts[parts.length - 1] || path;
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

const COLOR_SCHEME_KEY = "wcode:color-scheme";

export function getColorScheme(): "dark" | "light" {
  try {
    const saved = window.localStorage.getItem(COLOR_SCHEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // ignore storage errors
  }
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: light)").matches) {
    return "light";
  }
  return "dark";
}

export function setColorScheme(scheme: "dark" | "light"): void {
  try {
    window.localStorage.setItem(COLOR_SCHEME_KEY, scheme);
  } catch {
    // ignore storage errors
  }
  document.documentElement.setAttribute("data-color-scheme", scheme);
  notify();
}

export function toggleColorScheme(): void {
  setColorScheme(getColorScheme() === "dark" ? "light" : "dark");
}

export function applyAppearanceVars(): void {
  const { appearance } = state.config;
  const root = document.documentElement;
  root.setAttribute("data-theme", appearance.themePreset || "xcode");
  root.setAttribute("data-color-scheme", getColorScheme());
  root.style.setProperty("--text-intensity", String(appearance.textIntensity));
  root.style.setProperty("--bg-intensity", String(appearance.backgroundIntensity));
  const legacyDefault = '"SF Mono", "Cascadia Code", "JetBrains Mono", Consolas, monospace';
  const fontFam =
    !appearance.fontFamily || appearance.fontFamily.trim() === legacyDefault
      ? '"SF Mono", monospace'
      : appearance.fontFamily;
  root.style.setProperty("--editor-font-family", fontFam);
  root.style.setProperty("--editor-font-size", `${appearance.fontSize}px`);
  root.style.setProperty("--editor-line-height", String(appearance.lineHeight));
  root.style.setProperty(
    "--editor-ligatures",
    appearance.ligatures ? '"liga" 1, "calt" 1' : '"liga" 0, "calt" 0',
  );
}
