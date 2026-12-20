import { fileIcon, icons } from "../icons";
import { basename, joinPath, notify, state } from "../state";
import type { Conversation, DirEntryItem } from "../types";

const DEFAULT_IGNORED_NAMES = new Set([
  "node_modules",
  "target",
  "dist",
  ".git",
  "graphify-out",
]);

let showIgnoredFiles = false;

export interface SidebarCallbacks {
  onOpenFolder: () => void;
  onToggleDir: (path: string) => void;
  onOpenFile: (path: string) => void;
  onCreateFile: (parentDir: string) => void;
  onNewConversation: () => void;
  onNewGroup: () => void;
  onSelectConversation: (id: string) => void;
}

export function renderSidebar(cb: SidebarCallbacks): HTMLElement {
  const aside = document.createElement("aside");
  aside.className = "sidebar" + (state.sidebarOpen ? "" : " collapsed");

  if (state.sidebarMode === "files") {
    renderFilesMode(aside, cb);
  } else {
    renderAssistantMode(aside, cb);
  }

  return aside;
}

function renderFilesMode(aside: HTMLElement, cb: SidebarCallbacks): void {
  const sub = document.createElement("div");
  sub.className = "sidebar-subbar";

  const filesTab = document.createElement("button");
  filesTab.className = "sidebar-icon-tab active";
  filesTab.title = "Project Navigator";
  filesTab.innerHTML = icons.folder();

  const searchTab = document.createElement("button");
  searchTab.className = "sidebar-icon-tab";
  searchTab.title = "Filter Files";
  searchTab.innerHTML = icons.search();
  searchTab.onclick = () => {
    const input = aside.querySelector<HTMLInputElement>(".filter-pill input");
    input?.focus();
  };

  const spacer = document.createElement("div");
  spacer.className = "toolbar-spacer";

  const ignoreBtn = document.createElement("button");
  ignoreBtn.className = "sidebar-icon-tab" + (showIgnoredFiles ? " active" : "");
  ignoreBtn.title = showIgnoredFiles
    ? "Hide ignored folders (node_modules, target, dist, .git, graphify-out)"
    : "Show ignored folders (node_modules, target, dist, .git, graphify-out)";
  ignoreBtn.innerHTML = showIgnoredFiles ? icons.eye() : icons.eyeOff();
  ignoreBtn.onclick = () => {
    showIgnoredFiles = !showIgnoredFiles;
    notify();
  };

  const openBtn = document.createElement("button");
  openBtn.className = "sidebar-icon-tab";
  openBtn.title = "Open Folder (Ctrl+O)";
  openBtn.innerHTML = icons.plus();
  openBtn.onclick = cb.onOpenFolder;

  sub.append(filesTab, searchTab, spacer, ignoreBtn, openBtn);
  aside.append(sub);

  const scroll = document.createElement("div");
  scroll.className = "sidebar-scroll";

  if (!state.workspace) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const msg = document.createElement("span");
    msg.style.color = "var(--fg-dim)";
    msg.textContent = "No Workspace";
    const btn = document.createElement("button");
    btn.className = "quiet-link";
    btn.textContent = "Open Folder…";
    btn.onclick = cb.onOpenFolder;
    empty.append(msg, btn);
    scroll.append(empty);
  } else {
    const filter = state.sidebarFilter.trim().toLowerCase();
    const rootRow = document.createElement("div");
    rootRow.className = "tree-row" + (state.selectedPath === state.workspace ? " selected" : "");
    rootRow.style.paddingLeft = "6px";
    rootRow.innerHTML = `<span class="chevron">${icons.chevDown()}</span>${icons.appMark()}<span class="label" style="font-weight:600;color:var(--fg-primary)">${escapeText(basename(state.workspace))}</span>`;
    rootRow.onclick = () => {
      state.selectedPath = state.workspace;
      cb.onToggleDir(state.workspace!);
    };
    scroll.append(rootRow);

    const children = state.tree[state.workspace] ?? [];
    appendEntries(scroll, children, 1, filter, cb);
  }

  aside.append(scroll);
  aside.append(renderSidebarFooter(() => {
    if (!state.workspace) {
      cb.onOpenFolder();
      return;
    }
    const base = state.selectedPath && state.tree[state.selectedPath] ? state.selectedPath : state.workspace;
    cb.onCreateFile(base);
  }, "Filter"));
}

function appendEntries(
  container: HTMLElement,
  entries: DirEntryItem[],
  depth: number,
  filter: string,
  cb: SidebarCallbacks,
): void {
  for (const entry of entries) {
    if (!showIgnoredFiles && DEFAULT_IGNORED_NAMES.has(entry.name)) {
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

    row.onclick = () => {
      state.selectedPath = entry.path;
      if (entry.isDir) {
        cb.onToggleDir(entry.path);
      } else {
        cb.onOpenFile(entry.path);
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
    if (!showIgnoredFiles && DEFAULT_IGNORED_NAMES.has(e.name)) continue;
    if (e.name.toLowerCase().includes(filter)) return true;
    if (e.isDir && dirHasMatch(e.path, filter)) return true;
  }
  return false;
}

let convStatusFilter: "all" | "running" | "approval" = "all";

function renderAssistantMode(aside: HTMLElement, cb: SidebarCallbacks): void {
  const actions = document.createElement("div");
  actions.className = "conv-actions";

  const newConv = document.createElement("button");
  newConv.className = "sidebar-action-pill";
  newConv.style.flex = "1.4";
  newConv.textContent = "New Conversation";
  newConv.onclick = cb.onNewConversation;

  const newGroup = document.createElement("button");
  newGroup.className = "sidebar-action-pill";
  newGroup.style.flex = "0.9";
  newGroup.textContent = "New Group";
  newGroup.onclick = cb.onNewGroup;

  actions.append(newConv, newGroup);
  aside.append(actions);

  const runningCount = state.conversations.filter(
    (c) => c.status === "streaming" || c.status === "connecting",
  ).length;
  const approvalCount = state.conversations.filter((c) => c.status === "waiting_permission").length;

  const filterBar = document.createElement("div");
  filterBar.className = "conv-filter-bar";
  const filterDefs: { key: typeof convStatusFilter; label: string; count?: number }[] = [
    { key: "all", label: "All", count: state.conversations.length },
    { key: "running", label: "Running", count: runningCount },
    { key: "approval", label: "Approval", count: approvalCount },
  ];
  for (const def of filterDefs) {
    const pill = document.createElement("button");
    pill.className = "conv-filter-pill" + (convStatusFilter === def.key ? " active" : "");
    pill.textContent = def.count ? `${def.label} ${def.count}` : def.label;
    pill.onclick = () => {
      convStatusFilter = def.key;
      notify();
    };
    filterBar.append(pill);
  }
  aside.append(filterBar);

  const scroll = document.createElement("div");
  scroll.className = "sidebar-scroll";

  const filter = state.sidebarFilter.trim().toLowerCase();
  const grouped = new Map<string, Conversation[]>();
  for (const conv of state.conversations) {
    if (filter && !conv.title.toLowerCase().includes(filter)) continue;
    if (convStatusFilter === "running" && conv.status !== "streaming" && conv.status !== "connecting") continue;
    if (convStatusFilter === "approval" && conv.status !== "waiting_permission") continue;
    const list = grouped.get(conv.group) ?? [];
    list.push(conv);
    grouped.set(conv.group, list);
  }

  for (const [groupName, list] of grouped.entries()) {
    const collapsed = state.collapsedGroups.has(groupName);
    if (groupName !== "Active" || grouped.size > 1) {
      const header = document.createElement("div");
      header.className = "conv-group-header";
      header.innerHTML = `${collapsed ? icons.chevRight() : icons.chevDown()}${icons.folder()}<span>${escapeText(groupName)}</span>`;
      header.onclick = () => {
        if (collapsed) state.collapsedGroups.delete(groupName);
        else state.collapsedGroups.add(groupName);
        notify();
      };
      scroll.append(header);
    }

    if (collapsed) continue;

    for (const conv of list) {
      const row = document.createElement("div");
      row.className = "conv-row" + (conv.id === state.activeConversationId ? " selected" : "");

      const top = document.createElement("div");
      top.className = "conv-row-top";

      const title = document.createElement("span");
      title.className = "conv-row-title";
      title.textContent = conv.title;
      top.append(title);

      if (conv.unread) {
        const dot = document.createElement("span");
        dot.className = "unread-dot";
        dot.title = "Unread update";
        top.append(dot);
      }

      row.append(top);

      const sub = document.createElement("div");
      sub.className = "conv-row-sub";
      if (conv.status === "streaming" || conv.status === "connecting") {
        const dots = document.createElement("span");
        dots.className = "streaming-dots";
        dots.innerHTML = "<span></span><span></span><span></span>";
        sub.append(dots);
        const detail = document.createElement("span");
        detail.textContent = conv.statusDetail || "Working";
        sub.append(detail);
      } else if (conv.status === "waiting_permission") {
        const label = document.createElement("span");
        label.textContent = "Needs approval";
        label.style.color = "var(--fg-primary)";
        sub.append(label);
      } else if (conv.status === "error") {
        const label = document.createElement("span");
        label.textContent = "Error";
        label.style.color = "var(--diff-del-fg)";
        sub.append(label);
      } else {
        const label = document.createElement("span");
        label.textContent = formatTime(conv.createdAt);
        sub.append(label);
      }

      row.append(sub);
      row.onclick = () => cb.onSelectConversation(conv.id);
      scroll.append(row);
    }
  }

  aside.append(scroll);
  aside.append(renderSidebarFooter(cb.onNewConversation, "Filter conversations"));
}

function renderSidebarFooter(onAdd: () => void, placeholder: string): HTMLElement {
  const foot = document.createElement("div");
  foot.className = "sidebar-footer";

  const add = document.createElement("button");
  add.className = "mini-circle";
  add.title = "New";
  add.innerHTML = icons.plus();
  add.onclick = onAdd;

  const pill = document.createElement("div");
  pill.className = "filter-pill";
  pill.innerHTML = icons.search();

  const input = document.createElement("input");
  input.type = "text";
  input.placeholder = placeholder;
  input.value = state.sidebarFilter;
  input.oninput = () => {
    state.sidebarFilter = input.value;
    // Update tree/conversations cleanly on input without losing focus.
    const pos = input.selectionStart ?? input.value.length;
    notify();
    const next = document.querySelector<HTMLInputElement>(".filter-pill input");
    if (next) {
      next.focus();
      next.setSelectionRange(pos, pos);
    }
  };
  pill.append(input);

  foot.append(add, pill);
  return foot;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function escapeText(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export { joinPath };
