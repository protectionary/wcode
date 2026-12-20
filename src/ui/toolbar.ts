import { icons } from "../icons";
import { api } from "../ipc";
import { basename, notify, state } from "../state";

export interface ToolbarActions {
  onRunToggle: () => void;
  onNewConversation: () => void;
  onOpenFolder: () => void;
  onOpenCustomize: () => void;
  onOpenAppearance: () => void;
  onOpenProviders: () => void;
  onHistoryBack: () => void;
  onHistoryForward: () => void;
}

export const TOOLBAR_CATALOG: { id: string; label: string; icon: () => string }[] = [
  { id: "nav_switch", label: "Navigator / Assistant", icon: icons.listTree },
  { id: "run_stop", label: "Run / Stop", icon: icons.play },
  { id: "history", label: "Back / Forward", icon: icons.chevLeft },
  { id: "title_activity", label: "Title / Activity", icon: icons.appMark },
  { id: "spacer", label: "Flexible Space", icon: icons.more },
  { id: "new_conversation", label: "New Conversation", icon: icons.newChat },
  { id: "scheme", label: "Target / Destination", icon: icons.laptop },
  { id: "issues", label: "Issues", icon: icons.warning },
  { id: "editor_actions", label: "Editor Options", icon: icons.sliders },
  { id: "mode_chooser", label: "Mode Chooser", icon: icons.modeReview },
  { id: "inspector_toggle", label: "Inspector", icon: icons.sidebarRight },
];

export function renderWindowDots(): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "window-dots";

  const close = document.createElement("button");
  close.className = "win-dot close";
  close.title = "Close";
  close.innerHTML = icons.closeTiny;
  close.onclick = () => api.winClose();

  const min = document.createElement("button");
  min.className = "win-dot min";
  min.title = "Minimize";
  min.innerHTML = icons.minTiny;
  min.onclick = () => api.winMinimize();

  const max = document.createElement("button");
  max.className = "win-dot max";
  max.title = "Maximize";
  max.innerHTML = icons.maxTiny;
  max.onclick = () => api.winToggleMaximize();

  wrap.append(close, min, max);
  return wrap;
}

function buildNavSwitch(): HTMLElement {
  const group = document.createElement("div");
  group.className = "pill-group";

  const toggleBtn = document.createElement("button");
  toggleBtn.className = "pill-btn" + (state.sidebarOpen && state.sidebarMode === "files" ? " active" : "");
  toggleBtn.title = "File Navigator (Ctrl+B)";
  toggleBtn.innerHTML = icons.listTree();
  toggleBtn.onclick = () => {
    if (state.sidebarOpen && state.sidebarMode === "files") {
      state.sidebarOpen = false;
    } else {
      state.sidebarOpen = true;
      state.sidebarMode = "files";
    }
    notify();
  };

  const aiBtn = document.createElement("button");
  aiBtn.className = "pill-btn" + (state.sidebarOpen && state.sidebarMode === "assistant" ? " active" : "");
  aiBtn.title = "Coding Assistant Conversations";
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

  group.append(toggleBtn, aiBtn);
  return group;
}

function buildRunStop(actions: ToolbarActions): HTMLElement {
  const group = document.createElement("div");
  group.className = "pill-group";

  const play = document.createElement("button");
  play.className = "pill-btn" + (state.taskRunning ? " active" : "");
  play.title = `Run: ${state.config.runCommand}`;
  play.innerHTML = icons.play();
  play.disabled = !state.workspace;
  play.onclick = actions.onRunToggle;

  const stop = document.createElement("button");
  stop.className = "pill-btn";
  stop.title = "Stop Task";
  stop.innerHTML = icons.stop();
  stop.disabled = !state.taskRunning;
  stop.onclick = async () => {
    await api.stopTask();
    state.taskRunning = false;
    state.taskStatus = "Stopped";
    notify();
  };

  group.append(play, stop);
  return group;
}

export function renderToolbar(actions: ToolbarActions): HTMLElement {
  const bar = document.createElement("div");
  bar.className = "toolbar";
  bar.setAttribute("data-tauri-drag-region", "");

  bar.oncontextmenu = (e) => {
    e.preventDefault();
    actions.onOpenCustomize();
  };

  bar.ondblclick = (e) => {
    if (e.target === bar) api.winToggleMaximize();
  };

  bar.append(renderWindowDots(), buildNavSwitch());
  if (state.config.toolbarItems.includes("run_stop")) {
    bar.append(buildRunStop(actions));
  }

  for (const id of state.config.toolbarItems) {
    if (id === "nav_switch" || id === "run_stop") continue;
    const el = buildToolbarItem(id, actions);
    if (el) bar.append(el);
  }

  return bar;
}

function buildToolbarItem(id: string, actions: ToolbarActions): HTMLElement | null {
  switch (id) {
    case "spacer": {
      const s = document.createElement("div");
      s.className = "toolbar-spacer";
      s.setAttribute("data-tauri-drag-region", "");
      return s;
    }
    case "history": {
      const group = document.createElement("div");
      group.className = "pill-group";

      const back = document.createElement("button");
      back.className = "pill-btn";
      back.title = "Back";
      back.innerHTML = icons.chevLeft();
      back.disabled = state.navIndex <= 0;
      back.onclick = actions.onHistoryBack;

      const fwd = document.createElement("button");
      fwd.className = "pill-btn";
      fwd.title = "Forward";
      fwd.innerHTML = icons.chevRight();
      fwd.disabled = state.navIndex >= state.navHistory.length - 1;
      fwd.onclick = actions.onHistoryForward;

      group.append(back, fwd);
      return group;
    }
    case "title_activity": {
      const wrap = document.createElement("div");
      wrap.className = "title-activity";
      wrap.setAttribute("data-tauri-drag-region", "");

      const icon = document.createElement("div");
      icon.className = "title-activity-icon";
      icon.innerHTML = icons.appMark();

      const stack = document.createElement("div");
      stack.className = "title-activity-stack";
      stack.setAttribute("data-tauri-drag-region", "");

      const name = document.createElement("div");
      name.className = "title-activity-name";
      name.textContent = state.workspace ? basename(state.workspace) : "wcode";

      const sub = document.createElement("div");
      sub.className = "title-activity-sub";
      if (state.taskRunning) {
        const sp = document.createElement("span");
        sp.className = "spinner";
        sub.append(sp);
      }
      const subText = document.createElement("span");
      subText.textContent = state.taskStatus || (state.workspace ? "Ready" : "No workspace");
      sub.append(subText);

      stack.append(name, sub);
      wrap.append(icon, stack);
      return wrap;
    }
    case "new_conversation": {
      const btn = document.createElement("button");
      btn.className = "circle-btn";
      btn.title = "New Conversation";
      btn.innerHTML = icons.newChat();
      btn.onclick = actions.onNewConversation;
      return btn;
    }
    case "scheme": {
      const pill = document.createElement("button");
      pill.className = "pill-text";
      pill.title = "Open Workspace / Run Target";
      const ws = state.workspace ? basename(state.workspace) : "Open Folder";
      pill.innerHTML = `${icons.folder()}<span>${escapeText(ws)}</span><span class="sep">&rsaquo;</span>${icons.laptop()}<span class="muted">Windows x64</span>`;
      pill.onclick = actions.onOpenFolder;
      return pill;
    }
    case "issues": {
      const total = state.diagnostics.errors + state.diagnostics.warnings;
      if (total === 0) return null;
      const pill = document.createElement("button");
      pill.className = "pill-text";
      pill.title = `${state.diagnostics.errors} errors, ${state.diagnostics.warnings} warnings`;
      pill.innerHTML = `${state.diagnostics.errors > 0 ? icons.errorCircle() : icons.warning()}<span>${total}</span>`;
      pill.onclick = () => {
        state.inspectorOpen = true;
        state.inspectorMode = "info";
        notify();
      };
      return pill;
    }
    case "editor_actions": {
      const group = document.createElement("div");
      group.className = "pill-group";

      const appearance = document.createElement("button");
      appearance.className = "pill-btn";
      appearance.title = "Appearance & Theme (Ctrl+,)";
      appearance.innerHTML = icons.sliders();
      appearance.onclick = actions.onOpenAppearance;

      const customize = document.createElement("button");
      customize.className = "pill-btn";
      customize.title = "Customize Toolbar";
      customize.innerHTML = icons.settings();
      customize.onclick = actions.onOpenCustomize;

      group.append(appearance, customize);
      return group;
    }
    case "mode_chooser": {
      const group = document.createElement("div");
      group.className = "pill-group";

      const modes: { id: "code" | "plan" | "diff"; icon: () => string; title: string }[] = [
        { id: "code", icon: icons.code, title: "Editor View" },
        { id: "plan", icon: icons.modePlan, title: "Plan Artifact View" },
        { id: "diff", icon: icons.modeReview, title: "Diff Review" },
      ];

      for (const m of modes) {
        const btn = document.createElement("button");
        btn.className = "pill-btn" + (state.modeView === m.id ? " active" : "");
        btn.title = m.title;
        btn.innerHTML = m.icon();
        btn.onclick = () => {
          state.modeView = m.id;
          if (m.id === "plan") {
            state.inspectorOpen = true;
            state.inspectorMode = "agent";
          }
          notify();
        };
        group.append(btn);
      }
      return group;
    }
    case "inspector_toggle": {
      const btn = document.createElement("button");
      btn.className = "circle-btn" + (state.inspectorOpen ? " active" : "");
      btn.title = "Toggle Inspector / Agent (Ctrl+I)";
      btn.innerHTML = icons.sidebarRight();
      btn.onclick = () => {
        state.inspectorOpen = !state.inspectorOpen;
        notify();
      };
      return btn;
    }
    default:
      return null;
  }
}

function escapeText(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
