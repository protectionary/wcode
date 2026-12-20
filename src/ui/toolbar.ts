import { icons } from "../icons";
import { api } from "../ipc";
import { allDiagnostics, basename, getEffectiveThemePreset, notify, state } from "../state";
import { THEME_PRESETS } from "../theme";
import type { EditorMode } from "../types";
import { showAnchoredMenu, showPopupMenu, type MenuEntry } from "./menu";

export interface ToolbarActions {
  onRunToggle: () => void;
  onStopTask: () => void;
  onNewConversation: () => void;
  onJumpToWaitingConversation: () => void;
  onOpenFolder: () => void;
  onOpenCustomize: () => void;
  onOpenAppearance: () => void;
  onOpenProviders: () => void;
  onHistoryBack: () => void;
  onHistoryForward: () => void;
  onSetEditorMode: (mode: EditorMode) => void;
  onSetWorkspaceTheme: (presetId: string | null) => void;
  onToggleLineWrap: () => void;
  onToggleQuietDiagnostics: () => void;
  onToggleLigatures: () => void;
}

export const TOOLBAR_CATALOG: { id: string; label: string; icon: () => string }[] = [
  { id: "left_sidebar_toggle", label: "Sidebar Toggle", icon: icons.sidebarLeft },
  { id: "run_stop", label: "Run / Stop", icon: icons.play },
  { id: "history", label: "Back / Forward", icon: icons.chevLeft },
  { id: "title_activity", label: "Title & Activity", icon: icons.appMark },
  { id: "spacer", label: "Flexible Space", icon: icons.more },
  { id: "new_conversation", label: "New Conversation", icon: icons.newChat },
  { id: "scheme", label: "Scheme / Destination", icon: icons.laptop },
  { id: "issues", label: "Issues Counter", icon: icons.warning },
  { id: "mode_chooser", label: "Editor Mode", icon: icons.modeAssistant },
  { id: "editor_options", label: "Editor Options", icon: icons.sliders },
  { id: "inspector_toggle", label: "Inspector Toggle", icon: icons.sidebarRight },
  { id: "debug_toggle", label: "Debug Area", icon: icons.panelBottom },
];

export function renderWindowDots(): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "window-dots";

  const close = document.createElement("button");
  close.type = "button";
  close.className = "win-dot close";
  close.title = "Close";
  close.innerHTML = icons.closeTiny;
  close.onclick = () => void api.winClose();

  const min = document.createElement("button");
  min.type = "button";
  min.className = "win-dot min";
  min.title = "Minimize";
  min.innerHTML = icons.minTiny;
  min.onclick = () => void api.winMinimize();

  const max = document.createElement("button");
  max.type = "button";
  max.className = "win-dot max";
  max.title = "Maximize";
  max.innerHTML = icons.maxTiny;
  max.onclick = () => void api.winToggleMaximize();

  wrap.append(close, min, max);
  return wrap;
}

export function renderSidebarTopChrome(actions: ToolbarActions): HTMLElement {
  const row = document.createElement("div");
  row.className = "sidebar-top-bar";
  row.setAttribute("data-tauri-drag-region", "");
  row.ondblclick = (e) => {
    if (e.target === row) void api.winToggleMaximize();
  };

  row.append(renderWindowDots());

  const leftIcons = document.createElement("div");
  leftIcons.className = "sidebar-top-group";

  const sideBtn = document.createElement("button");
  sideBtn.type = "button";
  sideBtn.className = "sidebar-top-btn" + (state.sidebarOpen && state.sidebarMode === "navigators" ? " active" : "");
  sideBtn.title = "Toggle Left Sidebar (Ctrl+0)";
  sideBtn.innerHTML = icons.sidebarLeft();
  sideBtn.onclick = () => {
    if (state.sidebarOpen && state.sidebarMode === "navigators") {
      state.sidebarOpen = false;
    } else {
      state.sidebarOpen = true;
      state.sidebarMode = "navigators";
    }
    notify();
  };

  const aiBtn = document.createElement("button");
  aiBtn.type = "button";
  aiBtn.className = "sidebar-top-btn" + (state.sidebarOpen && state.sidebarMode === "assistant" ? " active" : "");
  aiBtn.title = "Toggle Coding Assistant";
  aiBtn.innerHTML = icons.sparkles();
  aiBtn.onclick = () => {
    if (state.sidebarOpen && state.sidebarMode === "assistant") {
      state.sidebarOpen = false;
    } else {
      state.sidebarOpen = true;
      state.sidebarMode = "assistant";
    }
    notify();
  };

  leftIcons.append(sideBtn, aiBtn);
  row.append(leftIcons);

  const spacer = document.createElement("div");
  spacer.className = "sidebar-top-spacer";
  spacer.setAttribute("data-tauri-drag-region", "");
  row.append(spacer);

  const runGroup = document.createElement("div");
  runGroup.className = "sidebar-top-group";

  const stop = document.createElement("button");
  stop.type = "button";
  stop.className = "sidebar-icon-bare";
  stop.title = "Stop Task";
  stop.innerHTML = icons.stop();
  stop.disabled = !state.taskRunning;
  stop.onclick = actions.onStopTask;

  const play = document.createElement("button");
  play.type = "button";
  play.className = "sidebar-icon-bare" + (state.taskRunning ? " running" : "");
  play.title = `Run: ${state.config.runCommand}`;
  play.innerHTML = icons.play();
  play.disabled = !state.workspace;
  play.onclick = actions.onRunToggle;

  runGroup.append(stop, play);
  row.append(runGroup);

  return row;
}

export function renderCenterToolbarOverlay(actions: ToolbarActions): HTMLElement {
  const centerGroup = document.createElement("div");
  centerGroup.className = "tb-center-overlay";

  const newChatEl = buildToolbarItem("new_conversation", actions);
  if (newChatEl) centerGroup.append(newChatEl);
  const schemeEl = buildToolbarItem("scheme", actions);
  if (schemeEl) centerGroup.append(schemeEl);

  return centerGroup;
}

export function renderToolbar(actions: ToolbarActions): HTMLElement {
  const bar = document.createElement("header");
  bar.className = "toolbar";
  bar.setAttribute("data-tauri-drag-region", "");

  bar.oncontextmenu = (e) => {
    e.preventDefault();
    showPopupMenu(
      [
        { label: "Customize Toolbar…", onClick: actions.onOpenCustomize },
        { separator: true },
        { label: "Appearance…", shortcut: "Ctrl+,", onClick: actions.onOpenAppearance },
        { label: "Agent Providers…", onClick: actions.onOpenProviders },
      ],
      e.clientX,
      e.clientY,
    );
  };

  bar.ondblclick = (e) => {
    if (e.target === bar) void api.winToggleMaximize();
  };

  const narrow = window.innerWidth < 920;

  const leftGroup = document.createElement("div");
  leftGroup.className = "tb-section tb-left";
  leftGroup.setAttribute("data-tauri-drag-region", "");

  if (!state.sidebarOpen) {
    leftGroup.append(renderWindowDots());
    const navToggle = buildToolbarItem("left_sidebar_toggle", actions);
    if (navToggle) leftGroup.append(navToggle);
    const runStop = buildToolbarItem("run_stop", actions);
    if (runStop) leftGroup.append(runStop);
  }

  if (!narrow) {
    const historyEl = buildToolbarItem("history", actions);
    if (historyEl) leftGroup.append(historyEl);
  }
  const titleEl = buildToolbarItem("title_activity", actions);
  if (titleEl) leftGroup.append(titleEl);

  const rightGroup = document.createElement("div");
  rightGroup.className = "tb-section tb-right";
  rightGroup.setAttribute("data-tauri-drag-region", "");

  if (!narrow) {
    const issuesEl = buildToolbarItem("issues", actions);
    if (issuesEl) rightGroup.append(issuesEl);
  }
  const modesEl = buildToolbarItem("mode_chooser", actions);
  if (modesEl) rightGroup.append(modesEl);
  const inspEl = buildToolbarItem("inspector_toggle", actions);
  if (inspEl) rightGroup.append(inspEl);

  const centerGroup = document.createElement("div");
  centerGroup.className = "tb-center-group";
  const newChatEl = buildToolbarItem("new_conversation", actions);
  if (newChatEl) centerGroup.append(newChatEl);
  const schemeEl = buildToolbarItem("scheme", actions);
  if (schemeEl) centerGroup.append(schemeEl);

  bar.append(leftGroup, centerGroup, rightGroup);
  return bar;
}

function buildToolbarItem(id: string, actions: ToolbarActions): HTMLElement | null {
  switch (id) {
    case "left_sidebar_toggle": {
      const capsule = document.createElement("div");
      capsule.className = "tb-capsule";

      const sideBtn = document.createElement("button");
      sideBtn.type = "button";
      sideBtn.className = "tb-pill-btn" + (state.sidebarOpen && state.sidebarMode === "navigators" ? " active" : "");
      sideBtn.title = "Toggle Left Sidebar (Ctrl+0)";
      sideBtn.innerHTML = icons.sidebarLeft();
      sideBtn.onclick = () => {
        if (state.sidebarOpen && state.sidebarMode === "navigators") {
          state.sidebarOpen = false;
        } else {
          state.sidebarOpen = true;
          state.sidebarMode = "navigators";
        }
        notify();
      };

      const aiBtn = document.createElement("button");
      aiBtn.type = "button";
      aiBtn.className = "tb-pill-btn" + (state.sidebarOpen && state.sidebarMode === "assistant" ? " active" : "");
      aiBtn.title = "Toggle Coding Assistant";
      aiBtn.innerHTML = icons.sparkles();
      aiBtn.onclick = () => {
        if (state.sidebarOpen && state.sidebarMode === "assistant") {
          state.sidebarOpen = false;
        } else {
          state.sidebarOpen = true;
          state.sidebarMode = "assistant";
        }
        notify();
      };

      capsule.append(sideBtn, aiBtn);
      return capsule;
    }

    case "run_stop": {
      const capsule = document.createElement("div");
      capsule.className = "tb-capsule";

      const play = document.createElement("button");
      play.type = "button";
      play.className = "tb-pill-btn" + (state.taskRunning ? " running" : "");
      play.title = `Run: ${state.config.runCommand}`;
      play.innerHTML = icons.play();
      play.disabled = !state.workspace;
      play.onclick = actions.onRunToggle;

      const stop = document.createElement("button");
      stop.type = "button";
      stop.className = "tb-pill-btn";
      stop.title = "Stop Task";
      stop.innerHTML = icons.stop();
      stop.disabled = !state.taskRunning;
      stop.onclick = actions.onStopTask;

      capsule.append(play, stop);
      return capsule;
    }

    case "history": {
      const capsule = document.createElement("div");
      capsule.className = "tb-capsule";

      const back = document.createElement("button");
      back.type = "button";
      back.className = "tb-pill-btn";
      back.title = "Back";
      back.innerHTML = icons.chevLeft();
      back.disabled = state.navIndex <= 0;
      back.onclick = actions.onHistoryBack;

      const fwd = document.createElement("button");
      fwd.type = "button";
      fwd.className = "tb-pill-btn";
      fwd.title = "Forward";
      fwd.innerHTML = icons.chevRight();
      fwd.disabled = state.navIndex >= state.navHistory.length - 1;
      fwd.onclick = actions.onHistoryForward;

      capsule.append(back, fwd);
      return capsule;
    }

    case "title_activity": {
      const wrap = document.createElement("div");
      wrap.className = "title-activity";
      wrap.setAttribute("data-tauri-drag-region", "");

      const displayName = state.workspace ? basename(state.workspace) : "wcode";
      const mark = document.createElement("span");
      mark.className = "title-activity-icon";
      mark.innerHTML = displayName.toLowerCase() === "wcode" ? icons.appMark() : icons.folder();

      const textWrap = document.createElement("div");
      textWrap.className = "title-activity-text";

      const name = document.createElement("div");
      name.className = "title-activity-name";
      name.textContent = displayName;
      textWrap.append(name);

      if (state.taskRunning) {
        const sub = document.createElement("div");
        sub.className = "title-activity-sub";
        const sp = document.createElement("span");
        sp.className = "spinner";
        const subText = document.createElement("span");
        subText.textContent = state.taskStatus || "Building…";
        sub.append(sp, subText);
        textWrap.append(sub);
      }

      wrap.append(mark, textWrap);
      return wrap;
    }

    case "new_conversation": {
      const wrap = document.createElement("div");
      wrap.className = "tb-new-conv-wrap";

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tb-circle-btn";
      btn.title = "New Conversation";
      btn.innerHTML = icons.newChat();
      btn.onclick = actions.onNewConversation;
      wrap.append(btn);

      const waiting = state.conversations.filter((c) => !c.archived && c.status === "waiting_permission");
      const running = state.conversations.filter(
        (c) => !c.archived && (c.status === "streaming" || c.status === "connecting"),
      );
      if (waiting.length > 0 || running.length > 0) {
        const dotBtn = document.createElement("button");
        dotBtn.type = "button";
        dotBtn.className = "tb-status-dot-btn";
        dotBtn.title =
          waiting.length > 0
            ? `${waiting.length} Conversation Awaiting Input (Click to Jump)`
            : `${running.length} Background Agent Running`;
        const dot = document.createElement("span");
        dot.className = "tb-status-dot " + (waiting.length > 0 ? "waiting" : "running");
        dotBtn.append(dot);
        dotBtn.onclick = (e) => {
          e.stopPropagation();
          actions.onJumpToWaitingConversation();
        };
        wrap.append(dotBtn);
      }

      return wrap;
    }

    case "scheme": {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tb-capsule scheme-btn";
      btn.title = "Scheme & Destination";

      const wsName = state.workspace ? basename(state.workspace) : "Open Folder";
      const nameSpan = document.createElement("span");
      nameSpan.className = "scheme-name";
      nameSpan.textContent = wsName;

      const sep = document.createElement("span");
      sep.className = "scheme-sep";
      sep.textContent = "›";

      const dest = document.createElement("span");
      dest.className = "scheme-dest";
      dest.textContent = "Windows x64";

      btn.append(nameSpan, sep, dest);
      btn.onclick = (e) => {
        e.stopPropagation();
        showAnchoredMenu(
          btn,
          [
            { label: "Open Folder…", shortcut: "Ctrl+O", onClick: actions.onOpenFolder },
            { separator: true },
            { label: `Destination: Windows x64`, checked: true, onClick: () => {} },
            { label: `Build Command: ${state.config.runCommand}`, disabled: true },
          ],
          { title: "Scheme & Destination" },
        );
      };
      return btn;
    }

    case "spacer": {
      const s = document.createElement("div");
      s.className = "toolbar-spacer";
      s.setAttribute("data-tauri-drag-region", "");
      return s;
    }

    case "issues": {
      const diags = allDiagnostics();
      if (diags.length === 0) return null;
      const errors = diags.filter((d) => d.severity === "error").length;
      const warnings = diags.filter((d) => d.severity === "warning").length;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "issues-btn " + (errors > 0 ? "has-errors" : "has-warnings");
      btn.title = `${errors} Errors, ${warnings} Warnings`;
      btn.innerHTML = `${errors > 0 ? icons.errorCircle() : icons.warning()}<span>${diags.length}</span>`;
      btn.onclick = () => {
        state.sidebarOpen = true;
        state.sidebarMode = "navigators";
        state.navigatorTab = "issues";
        notify();
      };
      return btn;
    }

    case "mode_chooser": {
      const group = document.createElement("div");
      group.className = "tb-capsule mode-seg";

      const modes: { id: EditorMode; icon: () => string; title: string }[] = [
        { id: "canvas", icon: icons.modeCanvas, title: "Canvas" },
        { id: "review", icon: icons.modeReview, title: "Source-Control Review" },
      ];

      for (const m of modes) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "tb-pill-btn mode-seg-btn" + (state.editorMode === m.id ? " active" : "");
        btn.title = m.title;
        btn.innerHTML = m.icon();
        btn.onclick = () => actions.onSetEditorMode(m.id);
        group.append(btn);
      }
      return group;
    }

    case "editor_options": {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "toolbar-icon-btn";
      btn.title = "Adjust Editor Options";
      btn.innerHTML = icons.sliders();
      btn.onclick = (e) => {
        e.stopPropagation();
        const wsOverride = state.workspace ? state.config.workspaceThemes[state.workspace] : undefined;
        const currentPreset = getEffectiveThemePreset();
        const themeSubmenu: MenuEntry[] = [
          {
            label: "Use Global Theme",
            checked: !wsOverride,
            disabled: !state.workspace,
            onClick: () => actions.onSetWorkspaceTheme(null),
          },
          { separator: true },
          ...THEME_PRESETS.map((p) => ({
            label: p.darkLabel,
            checked: Boolean(wsOverride) && currentPreset === p.id,
            disabled: !state.workspace,
            onClick: () => actions.onSetWorkspaceTheme(p.id),
          })),
        ];

        showAnchoredMenu(
          btn,
          [
            {
              label: "Line Wrapping",
              checked: state.config.appearance.lineWrapping,
              onClick: actions.onToggleLineWrap,
            },
            {
              label: "Quiet Inline Diagnostics",
              checked: state.config.appearance.quietDiagnostics,
              onClick: actions.onToggleQuietDiagnostics,
            },
            {
              label: "Font Ligatures",
              checked: state.config.appearance.ligatures,
              onClick: actions.onToggleLigatures,
            },
            { separator: true },
            { label: "Choose Workspace Theme", submenu: themeSubmenu },
            { separator: true },
            { label: "Appearance…", shortcut: "Ctrl+,", onClick: actions.onOpenAppearance },
            { label: "Agent Providers…", onClick: actions.onOpenProviders },
            { label: "Customize Toolbar…", onClick: actions.onOpenCustomize },
          ],
          { title: "Adjust Editor Options", alignRight: true, minWidth: 228 },
        );
      };
      return btn;
    }

    case "inspector_toggle": {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tb-circle-btn" + (state.inspectorOpen ? " active" : "");
      btn.title = "Toggle Right Inspector (Ctrl+Alt+0)";
      btn.innerHTML = icons.sidebarRight();
      btn.onclick = () => {
        state.inspectorOpen = !state.inspectorOpen;
        notify();
      };
      return btn;
    }

    case "debug_toggle": {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "toolbar-icon-btn" + (state.debugOpen ? " active" : "");
      btn.title = "Toggle Debug Area (Ctrl+Shift+Y)";
      btn.innerHTML = icons.panelBottom();
      btn.onclick = () => {
        state.debugOpen = !state.debugOpen;
        notify();
      };
      return btn;
    }

    default:
      return null;
  }
}
