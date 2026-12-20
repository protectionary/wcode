export type ProviderKind = "acp" | "openai" | "gemini";

export interface ProviderProfile {
  id: string;
  name: string;
  kind: ProviderKind;
  command: string;
  args: string[];
  env: Record<string, string>;
  baseUrl: string;
  model: string;
  apiKey: string;
  apiKeyEnv: string;
}

export type ColorSchemePref = "system" | "dark" | "light";

export interface AppearanceConfig {
  themePreset: string;
  colorScheme: ColorSchemePref;
  textIntensity: number;
  backgroundIntensity: number;
  fgColorOverride?: string | null;
  bgColorOverride?: string | null;
  bgGradient: boolean;
  tokenOverrides: Record<string, string>;
  glassMode: "acrylic" | "mica" | string;
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  proseFontFamily: string;
  proseFontSize: number;
  consoleFontFamily: string;
  consoleFontSize: number;
  ligatures: boolean;
  quietDiagnostics: boolean;
  lineWrapping: boolean;
  autoOpenDebug: boolean;
}

export interface AppConfig {
  providers: ProviderProfile[];
  activeProviderId: string;
  appearance: AppearanceConfig;
  toolbarItems: string[];
  recentWorkspace: string | null;
  workspaceThemes: Record<string, string>;
  runCommand: string;
}

export interface DirEntryItem {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
}

export interface GitBranchInfo {
  current: string;
  branches: string[];
  dirty: boolean;
}

export interface GitStatusEntry {
  path: string;
  status: string;
  staged: boolean;
}

export interface GitStatusInfo {
  current: string;
  dirty: boolean;
  entries: GitStatusEntry[];
}

export interface GitCommitItem {
  hash: string;
  shortHash: string;
  author: string;
  date: string;
  subject: string;
}

export interface SearchMatch {
  path: string;
  line: number;
  col: number;
  text: string;
}

export interface PermissionOption {
  id: string;
  label: string;
  kind: string;
}

export interface PlanEntry {
  content: string;
  status: string;
  priority?: string | null;
}

export interface SlashCommand {
  name: string;
  description: string;
  inputHint?: string | null;
}

export type AgentEvent =
  | {
      type: "status";
      conversationId: string;
      providerId: string;
      state: "connecting" | "ready" | "streaming" | "waiting_permission" | "error" | "stopped" | string;
      detail: string;
    }
  | {
      type: "available_commands";
      conversationId: string;
      providerId: string;
      commands: SlashCommand[];
    }
  | { type: "text_delta"; conversationId: string; text: string }
  | { type: "thought_delta"; conversationId: string; text: string }
  | {
      type: "plan_update";
      conversationId: string;
      title: string;
      markdown: string;
      entries: PlanEntry[];
    }
  | {
      type: "tool_call";
      conversationId: string;
      id: string;
      title: string;
      kind: string;
      status: string;
      detail: string;
    }
  | {
      type: "diff";
      conversationId: string;
      id: string;
      path: string;
      oldContent: string;
      newContent: string;
      status: "pending" | "accepted" | "rejected" | "applied" | string;
      applied: boolean;
    }
  | {
      type: "permission_request";
      conversationId: string;
      requestId: string;
      toolCallId: string;
      title: string;
      detail: string;
      options: PermissionOption[];
    }
  | { type: "turn_done"; conversationId: string; stopReason: string }
  | {
      type: "error";
      conversationId: string;
      code: string;
      statusCode?: number | null;
      message: string;
    };

export interface TerminalEvent {
  stream: "stdout" | "stderr" | "status" | "exit" | string;
  data: string;
  code?: number | null;
  source: "shell" | "task" | string;
  timestamp?: number;
}

export interface OpenFileBuffer {
  path: string;
  name: string;
  content: string;
  savedContent: string;
  dirty: boolean;
  indentWidth: number;
  lineEnding: "LF" | "CRLF" | "CR";
  encoding: string;
}

export type TabItem =
  | { id: string; kind: "file"; path: string; title: string; pinned?: boolean }
  | { id: string; kind: "conversation"; conversationId: string; title: string; pinned?: boolean };

export interface EditorPaneState {
  id: string;
  tabs: TabItem[];
  activeTabId: string | null;
}

export type SplitNode =
  | { type: "pane"; paneId: string }
  | {
      type: "split";
      id: string;
      direction: "horizontal" | "vertical";
      ratio: number;
      first: SplitNode;
      second: SplitNode;
    };

export interface AnnotationNote {
  id: string;
  target: string;
  text: string;
  createdAt: number;
}

export interface TranscriptItem {
  id: string;
  kind: "user" | "assistant" | "tool" | "diff" | "permission" | "plan_ref" | "error";
  text?: string;
  thought?: string;
  toolId?: string;
  title?: string;
  toolKind?: string;
  status?: string;
  detail?: string;
  diffId?: string;
  path?: string;
  oldContent?: string;
  newContent?: string;
  applied?: boolean;
  requestId?: string;
  options?: PermissionOption[];
  resolvedLabel?: string;
  statusCode?: number | null;
  collapsed?: boolean;
  annotations?: AnnotationNote[];
}

export type ArtifactTab = "changes" | "plan" | "files" | "preview";

export interface Conversation {
  id: string;
  title: string;
  group: string;
  providerId: string;
  status: "idle" | "connecting" | "streaming" | "waiting_permission" | "error";
  statusDetail: string;
  unread: boolean;
  archived: boolean;
  createdAt: number;
  items: TranscriptItem[];
  planTitle: string;
  planMarkdown: string;
  planApproved: boolean | null;
  planAnnotations: AnnotationNote[];
  artifactTab: ArtifactTab;
  draft: string;
  planEditMode: boolean;
  canvasRatio: number;
}

export type NavigatorTab =
  | "project"
  | "source_control"
  | "bookmarks"
  | "find"
  | "issues"
  | "tests"
  | "debug"
  | "breakpoints"
  | "reports";

export type InspectorTab = "file" | "history" | "quick_help" | "workspace";

export type EditorMode = "canvas" | "assistant" | "review";

export interface DiagnosticItem {
  id: string;
  path: string;
  line: number;
  col: number;
  severity: "error" | "warning";
  message: string;
  source: "live" | "build";
}

export interface BookmarkItem {
  id: string;
  kind: "line" | "query";
  label: string;
  path?: string;
  line?: number;
  query?: string;
}

export interface BreakpointItem {
  id: string;
  path: string;
  line: number;
  enabled: boolean;
}

export interface ReportItem {
  id: string;
  command: string;
  startedAt: number;
  finishedAt: number | null;
  exitCode: number | null;
  status: "running" | "succeeded" | "failed";
  output: TerminalEvent[];
}

export interface AppState {
  config: AppConfig;
  workspace: string | null;
  tree: Record<string, DirEntryItem[]>;
  expandedDirs: Set<string>;
  selectedPath: string | null;
  showIgnoredFiles: boolean;

  sidebarOpen: boolean;
  sidebarMode: "navigators" | "assistant";
  navigatorTab: NavigatorTab;
  sidebarFilter: string;

  inspectorOpen: boolean;
  inspectorTab: InspectorTab;

  editorMode: EditorMode;
  splitRoot: SplitNode;
  panes: Record<string, EditorPaneState>;
  activePaneId: string;
  fileBuffers: Record<string, OpenFileBuffer>;
  navHistory: string[];
  navIndex: number;

  conversations: Conversation[];
  activeConversationId: string;
  collapsedGroups: Set<string>;
  selectedConversationIds: Set<string>;
  renamingConversationId: string | null;
  showArchivedConversations: boolean;

  debugOpen: boolean;
  debugFilterLevel: "all" | "stdout" | "stderr" | "status";
  debugFilterOrigin: "all" | "task" | "shell";
  terminalLines: TerminalEvent[];
  taskRunning: boolean;
  taskStatus: string;
  taskExitCode: number | null;
  taskStartedAt: number | null;

  git: GitBranchInfo;
  gitStatus: GitStatusInfo;
  fileHistory: Record<string, GitCommitItem[]>;
  gitDiffText: string;

  cursor: { line: number; col: number };
  selectionInfo: { chars: number; lines: number; text: string };
  liveDiagnostics: DiagnosticItem[];
  buildDiagnostics: DiagnosticItem[];
  diagnosticsEscalated: boolean;

  findQuery: string;
  findRegex: boolean;
  findCaseSensitive: boolean;
  findResults: SearchMatch[];
  findSearching: boolean;

  bookmarks: BookmarkItem[];
  breakpoints: BreakpointItem[];
  reports: ReportItem[];
  selectedReportId: string | null;
  testFiles: string[];

  lastError: { path: string; message: string } | null;
  commandsByProvider: Record<string, SlashCommand[]>;
  commandsLoadingProviderId: string | null;
  windowFocused: boolean;
}
