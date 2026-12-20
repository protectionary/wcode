import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type {
  AgentEvent,
  AppConfig,
  DirEntryItem,
  GitBranchInfo,
  GitCommitItem,
  GitStatusInfo,
  SearchMatch,
  SlashCommand,
  TerminalEvent,
} from "./types";

export const api = {
  getConfig: () => invoke<AppConfig>("get_config"),
  saveConfig: (cfg: AppConfig) => invoke<void>("save_config", { cfg }),
  setGlassMode: (mode: string) => invoke<void>("set_glass_mode", { mode }),

  listDir: (path: string, includeIgnored = false) =>
    invoke<DirEntryItem[]>("list_dir", { path, includeIgnored }),
  listWorkspaceFiles: (cwd: string, includeIgnored = false, maxFiles = 4000) =>
    invoke<string[]>("list_workspace_files", { cwd, includeIgnored, maxFiles }),
  searchWorkspace: (
    cwd: string,
    query: string,
    caseSensitive = false,
    includeIgnored = false,
    maxResults = 250,
  ) =>
    invoke<SearchMatch[]>("search_workspace", {
      cwd,
      query,
      caseSensitive,
      includeIgnored,
      maxResults,
    }),
  readFile: (path: string) => invoke<string>("read_file", { path }),
  writeFile: (path: string, content: string) => invoke<void>("write_file", { path, content }),
  createEntry: (path: string, isDir: boolean) => invoke<void>("create_entry", { path, isDir }),
  openFolder: () => invoke<string | null>("open_folder"),

  gitInfo: (cwd: string) => invoke<GitBranchInfo>("git_info", { cwd }),
  gitCheckout: (cwd: string, branch: string) => invoke<GitBranchInfo>("git_checkout", { cwd, branch }),
  gitStatus: (cwd: string) => invoke<GitStatusInfo>("git_status", { cwd }),
  gitFileHistory: (cwd: string, path: string, limit = 30) =>
    invoke<GitCommitItem[]>("git_file_history", { cwd, path, limit }),
  gitDiff: (cwd: string, path: string | null = null) =>
    invoke<string>("git_diff", { cwd, path }),

  agentSendPrompt: (req: {
    conversationId: string;
    providerId: string;
    cwd: string;
    prompt: string;
    history: { role: string; content: string }[];
    activeFilePath?: string | null;
    activeFileContent?: string | null;
  }) => invoke<void>("agent_send_prompt", { req }),

  agentListCommands: (conversationId: string, providerId: string, cwd: string) =>
    invoke<SlashCommand[]>("agent_list_commands", { conversationId, providerId, cwd }),

  agentResolvePermission: (requestId: string, optionId: string | null) =>
    invoke<boolean>("agent_resolve_permission", { requestId, optionId }),

  agentStop: (conversationId: string, providerId: string) =>
    invoke<void>("agent_stop", { conversationId, providerId }),

  agentSwitchProvider: () => invoke<void>("agent_switch_provider"),

  terminalStart: (cwd: string) => invoke<void>("terminal_start", { cwd }),
  terminalInput: (line: string) => invoke<void>("terminal_input", { line }),
  terminalStop: () => invoke<void>("terminal_stop"),
  runTask: (cwd: string, command: string) => invoke<void>("run_task", { cwd, command }),
  stopTask: () => invoke<void>("stop_task"),

  onAgentEvent: (handler: (ev: AgentEvent) => void): Promise<UnlistenFn> =>
    listen<AgentEvent>("agent-event", (e) => handler(e.payload)),

  onTerminalEvent: (handler: (ev: TerminalEvent) => void): Promise<UnlistenFn> =>
    listen<TerminalEvent>("terminal-event", (e) => handler(e.payload)),

  onFocusChanged: (handler: (focused: boolean) => void): Promise<UnlistenFn> =>
    getCurrentWindow().onFocusChanged(({ payload }) => handler(payload)),

  winClose: () => getCurrentWindow().close(),
  winMinimize: () => getCurrentWindow().minimize(),
  winToggleMaximize: () => getCurrentWindow().toggleMaximize(),
};
