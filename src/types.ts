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

export interface AppearanceConfig {
  themePreset: string;
  textIntensity: number;
  backgroundIntensity: number;
  glassMode: "acrylic" | "mica" | string;
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  ligatures: boolean;
  quietDiagnostics: boolean;
}

export interface AppConfig {
  providers: ProviderProfile[];
  activeProviderId: string;
  appearance: AppearanceConfig;
  toolbarItems: string[];
  recentWorkspace: string | null;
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
}

export interface OpenFileTab {
  path: string;
  name: string;
  content: string;
  savedContent: string;
  dirty: boolean;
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
  addedLines?: number;
}

export interface Conversation {
  id: string;
  title: string;
  group: string;
  providerId: string;
  status: "idle" | "connecting" | "streaming" | "waiting_permission" | "error";
  statusDetail: string;
  unread: boolean;
  createdAt: number;
  items: TranscriptItem[];
  planTitle: string;
  planMarkdown: string;
  planOpen: boolean;
  planApproved: boolean | null;
}

export type ModeView = "code" | "plan" | "diff";

export interface AppState {
  config: AppConfig;
  workspace: string | null;
  tree: Record<string, DirEntryItem[]>;
  expandedDirs: Set<string>;
  selectedPath: string | null;
  sidebarOpen: boolean;
  sidebarMode: "files" | "assistant";
  sidebarFilter: string;
  inspectorOpen: boolean;
  inspectorMode: "agent" | "changes" | "info";
  modeView: ModeView;
  terminalOpen: boolean;
  terminalLines: TerminalEvent[];
  taskRunning: boolean;
  taskStatus: string;
  tabs: OpenFileTab[];
  activeTabPath: string | null;
  navHistory: string[];
  navIndex: number;
  conversations: Conversation[];
  activeConversationId: string;
  collapsedGroups: Set<string>;
  git: GitBranchInfo;
  cursor: { line: number; col: number };
  diagnostics: { errors: number; warnings: number };
  planEditMode: boolean;
  lastError: string | null;
  commandsByProvider: Record<string, SlashCommand[]>;
  commandsLoadingProviderId: string | null;
}
