import { fileIcon, icons } from "../icons";
import { basename, state } from "../state";

export interface TabsCallbacks {
  onSelectTab: (path: string) => void;
  onCloseTab: (path: string) => void;
}

export function renderJumpBar(): HTMLElement {
  const bar = document.createElement("div");
  bar.className = "jumpbar";

  const grid = document.createElement("span");
  grid.style.color = "var(--fg-muted)";
  grid.innerHTML = icons.grid();
  bar.append(grid);

  const crumbs = document.createElement("div");
  crumbs.className = "breadcrumbs";

  const wsName = state.workspace ? basename(state.workspace) : "wcode";
  const parts: string[] = [wsName];

  if (state.modeView === "plan") {
    parts.push("Plan Artifact");
  } else if (state.modeView === "diff") {
    parts.push("Diff Review");
  } else if (state.activeTabPath) {
    let rel = state.activeTabPath;
    if (state.workspace && rel.toLowerCase().startsWith(state.workspace.toLowerCase())) {
      rel = rel.slice(state.workspace.length).replace(/^[\\/]+/, "");
    }
    for (const seg of rel.split(/[\\/]+/).filter(Boolean)) {
      parts.push(seg);
    }
  } else {
    parts.push("No Selection");
  }

  parts.forEach((seg, idx) => {
    if (idx > 0) {
      const sep = document.createElement("span");
      sep.className = "crumb-sep";
      sep.textContent = "›";
      crumbs.append(sep);
    }
    const span = document.createElement("span");
    span.textContent = seg;
    if (idx === parts.length - 1) span.className = "crumb-active";
    crumbs.append(span);
  });

  bar.append(crumbs);
  return bar;
}

export function renderTabBar(cb: TabsCallbacks): HTMLElement {
  const bar = document.createElement("div");
  bar.className = "tabbar";

  for (const tab of state.tabs) {
    const el = document.createElement("div");
    el.className = "tab-item" + (tab.path === state.activeTabPath && state.modeView === "code" ? " active" : "");
    el.title = tab.path;

    const icon = document.createElement("span");
    icon.innerHTML = fileIcon(tab.name);
    icon.style.opacity = "0.78";

    const label = document.createElement("span");
    label.textContent = tab.name;

    el.append(icon, label);

    if (tab.dirty) {
      const dot = document.createElement("span");
      dot.className = "tab-dirty";
      el.append(dot);
    }

    const close = document.createElement("button");
    close.className = "tab-close";
    close.title = "Close tab";
    close.innerHTML = icons.close();
    close.onclick = (e) => {
      e.stopPropagation();
      cb.onCloseTab(tab.path);
    };
    el.append(close);

    el.onclick = () => cb.onSelectTab(tab.path);
    bar.append(el);
  }

  return bar;
}
