import { extractSymbols } from "../editor";
import { fileIcon, icons } from "../icons";
import { basename, dirname, relativePath, state } from "../state";
import type { EditorPaneState, TabItem } from "../types";
import { closeActiveMenu, showPopupMenu } from "./menu";

export interface TabsCallbacks {
  onSelectTab: (paneId: string, tabId: string) => void;
  onCloseTab: (paneId: string, tabId: string) => void;
  onCloseOtherTabs: (paneId: string, tabId: string) => void;
  onPinTab: (paneId: string, tabId: string) => void;
  onSplitPane: (paneId: string, direction: "horizontal" | "vertical") => void;
  onClosePane: (paneId: string) => void;
  onReorderTab: (paneId: string, fromId: string, toId: string) => void;
  onOpenFileFromJump: (paneId: string, path: string) => void;
  onJumpToSymbol: (paneId: string, line: number) => void;
}

let jumpPopupEl: HTMLElement | null = null;

export function closeJumpPopup(): void {
  jumpPopupEl?.remove();
  jumpPopupEl = null;
}

export function renderTabBar(pane: EditorPaneState, cb: TabsCallbacks, canClosePane: boolean): HTMLElement {
  const bar = document.createElement("div");
  bar.className = "tabbar" + (pane.tabs.length === 0 ? " tabbar-empty" : "");

  let dragTabId: string | null = null;

  for (const tab of pane.tabs) {
    const el = document.createElement("div");
    const isActive = tab.id === pane.activeTabId;
    el.className = "tab-item" + (isActive ? " active" : "") + (tab.pinned ? " pinned" : "");
    el.draggable = true;

    if (tab.kind === "file") {
      const buf = state.fileBuffers[tab.path];
      el.title = tab.path;
      const ic = document.createElement("span");
      ic.innerHTML = fileIcon(tab.title);
      el.append(ic);

      const label = document.createElement("span");
      label.className = "tab-title";
      label.textContent = tab.title;
      el.append(label);

      if (buf?.dirty) {
        const dot = document.createElement("span");
        dot.className = "tab-dirty";
        el.append(dot);
      }
    } else {
      const conv = state.conversations.find((c) => c.id === tab.conversationId);
      const dot = document.createElement("span");
      dot.className =
        "status-dot" +
        (conv?.status === "streaming" || conv?.status === "connecting"
          ? " running"
          : conv?.status === "waiting_permission"
            ? " waiting"
            : conv?.status === "error"
              ? " error"
              : "");
      el.append(dot);

      const label = document.createElement("span");
      label.className = "tab-title";
      label.textContent = conv?.title || tab.title;
      el.append(label);
    }

    if (tab.pinned) {
      const p = document.createElement("span");
      p.innerHTML = icons.pin();
      p.style.color = "var(--fg-dim)";
      el.append(p);
    } else {
      const close = document.createElement("button");
      close.type = "button";
      close.className = "tab-close";
      close.title = "Close Tab";
      close.innerHTML = icons.close();
      close.onclick = (e) => {
        e.stopPropagation();
        cb.onCloseTab(pane.id, tab.id);
      };
      el.append(close);
    }

    el.onclick = () => cb.onSelectTab(pane.id, tab.id);
    el.oncontextmenu = (e) => {
      e.preventDefault();
      showPopupMenu(
        [
          { label: tab.pinned ? "Unpin Tab" : "Pin Tab", onClick: () => cb.onPinTab(pane.id, tab.id) },
          { separator: true },
          { label: "Split Right", onClick: () => cb.onSplitPane(pane.id, "horizontal") },
          { label: "Split Down", onClick: () => cb.onSplitPane(pane.id, "vertical") },
          { separator: true },
          { label: "Close Tab", onClick: () => cb.onCloseTab(pane.id, tab.id) },
          { label: "Close Other Tabs", onClick: () => cb.onCloseOtherTabs(pane.id, tab.id) },
          { label: "Close Pane", disabled: !canClosePane, onClick: () => cb.onClosePane(pane.id) },
        ],
        e.clientX,
        e.clientY,
      );
    };

    el.ondragstart = () => {
      dragTabId = tab.id;
    };
    el.ondragover = (e) => {
      if (!dragTabId || dragTabId === tab.id) return;
      e.preventDefault();
      el.classList.add("drag-over");
    };
    el.ondragleave = () => el.classList.remove("drag-over");
    el.ondrop = (e) => {
      e.preventDefault();
      el.classList.remove("drag-over");
      if (!dragTabId || dragTabId === tab.id) return;
      cb.onReorderTab(pane.id, dragTabId, tab.id);
      dragTabId = null;
    };
    el.ondragend = () => {
      dragTabId = null;
      bar.querySelectorAll(".drag-over").forEach((n) => n.classList.remove("drag-over"));
    };

    bar.append(el);
  }

  const spacer = document.createElement("div");
  spacer.className = "tabbar-spacer";
  bar.append(spacer);

  const splitR = document.createElement("button");
  splitR.type = "button";
  splitR.className = "tabbar-action";
  splitR.title = "Split Right";
  splitR.innerHTML = icons.splitRight();
  splitR.onclick = () => cb.onSplitPane(pane.id, "horizontal");

  const splitD = document.createElement("button");
  splitD.type = "button";
  splitD.className = "tabbar-action";
  splitD.title = "Split Down";
  splitD.innerHTML = icons.splitDown();
  splitD.onclick = () => cb.onSplitPane(pane.id, "vertical");

  bar.append(splitR, splitD);

  if (canClosePane) {
    const closeP = document.createElement("button");
    closeP.type = "button";
    closeP.className = "tabbar-action";
    closeP.title = "Close Pane";
    closeP.innerHTML = icons.close();
    closeP.onclick = () => cb.onClosePane(pane.id);
    bar.append(closeP);
  }

  return bar;
}

export function renderJumpBar(pane: EditorPaneState, tab: TabItem, cb: TabsCallbacks): HTMLElement | null {
  if (tab.kind !== "file") return null;

  const bar = document.createElement("div");
  bar.className = "jumpbar";

  const crumbs = document.createElement("div");
  crumbs.className = "breadcrumbs";

  const wsName = state.workspace ? basename(state.workspace) : "wcode";
  const rel = relativePath(state.workspace, tab.path);
  const segments = rel.split(/[\\/]+/).filter(Boolean);

  const rootBtn = makeCrumb(wsName, false, (e) => {
    e.stopPropagation();
    if (!state.workspace) return;
    const entries = state.tree[state.workspace] ?? [];
    openFilterPopup(
      rootBtn,
      entries.filter((x) => !x.isDir).map((x) => ({ label: x.name, meta: "", onSelect: () => cb.onOpenFileFromJump(pane.id, x.path) })),
    );
  });
  crumbs.append(rootBtn);

  let currentDir = state.workspace ?? "";
  segments.forEach((seg, idx) => {
    const sep = document.createElement("span");
    sep.className = "crumb-sep";
    sep.textContent = "›";
    crumbs.append(sep);

    const isFile = idx === segments.length - 1;
    const parentDir = isFile ? dirname(tab.path) : currentDir;
    if (!isFile && state.workspace) {
      const sepChar = state.workspace.includes("\\") ? "\\" : "/";
      currentDir = currentDir ? `${currentDir}${sepChar}${seg}` : seg;
    }

    const btn = makeCrumb(seg, isFile, (e) => {
      e.stopPropagation();
      const siblings = (state.tree[parentDir] ?? []).filter((x) => !x.isDir);
      const items = siblings.map((s) => ({
        label: s.name,
        meta: s.path === tab.path ? "Current" : "",
        onSelect: () => cb.onOpenFileFromJump(pane.id, s.path),
      }));
      if (items.length === 0) return;
      openFilterPopup(btn, items);
    });
    crumbs.append(btn);
  });

  const buf = state.fileBuffers[tab.path];
  if (buf) {
    const symbols = extractSymbols(tab.path, buf.content);
    let activeSymbol = symbols[0] ?? null;
    for (const s of symbols) {
      if (s.line <= state.cursor.line) activeSymbol = s;
    }

    const symSep = document.createElement("span");
    symSep.className = "crumb-sep";
    symSep.textContent = "›";
    crumbs.append(symSep);

    const symBtn = makeCrumb(activeSymbol ? activeSymbol.name : "No Selection", Boolean(activeSymbol), (e) => {
      e.stopPropagation();
      if (symbols.length === 0) return;
      openFilterPopup(
        symBtn,
        symbols.map((s) => ({
          label: s.name,
          meta: `${s.kind} · L${s.line}`,
          onSelect: () => cb.onJumpToSymbol(pane.id, s.line),
        })),
      );
    });
    crumbs.append(symBtn);
  }

  bar.append(crumbs);
  return bar;
}

function makeCrumb(label: string, active: boolean, onclick: (e: MouseEvent) => void): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "crumb-btn" + (active ? " active" : "");
  btn.textContent = label;
  btn.onclick = onclick;
  return btn;
}

function openFilterPopup(
  anchor: HTMLElement,
  items: { label: string; meta: string; onSelect: () => void }[],
): void {
  closeActiveMenu();
  closeJumpPopup();

  const r = anchor.getBoundingClientRect();
  const pop = document.createElement("div");
  pop.className = "popover";
  pop.style.minWidth = "220px";
  pop.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - 260))}px`;
  pop.style.top = `${r.bottom + 4}px`;
  pop.onclick = (e) => e.stopPropagation();

  const filterInput = document.createElement("input");
  filterInput.type = "text";
  filterInput.className = "jump-popup-filter";
  filterInput.placeholder = "Filter…";

  const list = document.createElement("div");
  list.style.display = "flex";
  list.style.flexDirection = "column";
  list.style.maxHeight = "260px";
  list.style.overflowY = "auto";

  let activeIdx = 0;
  let filtered = items;

  const renderList = () => {
    const q = filterInput.value.trim().toLowerCase();
    filtered = q ? items.filter((it) => it.label.toLowerCase().includes(q)) : items;
    if (activeIdx >= filtered.length) activeIdx = Math.max(0, filtered.length - 1);
    list.innerHTML = "";
    filtered.forEach((it, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "popover-item" + (idx === activeIdx ? " active" : "");
      const lSpan = document.createElement("span");
      lSpan.textContent = it.label;
      lSpan.style.flex = "1";
      lSpan.style.overflow = "hidden";
      lSpan.style.textOverflow = "ellipsis";
      btn.append(lSpan);
      if (it.meta) {
        const mSpan = document.createElement("span");
        mSpan.textContent = it.meta;
        mSpan.style.fontSize = "10px";
        mSpan.style.color = "var(--fg-secondary)";
        mSpan.style.fontFamily = "var(--font-mono)";
        btn.append(mSpan);
      }
      btn.onclick = () => {
        closeJumpPopup();
        it.onSelect();
      };
      list.append(btn);
    });
  };

  filterInput.oninput = () => {
    activeIdx = 0;
    renderList();
  };
  filterInput.onkeydown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeJumpPopup();
    } else if (e.key === "ArrowDown" && filtered.length > 0) {
      e.preventDefault();
      activeIdx = (activeIdx + 1) % filtered.length;
      renderList();
    } else if (e.key === "ArrowUp" && filtered.length > 0) {
      e.preventDefault();
      activeIdx = (activeIdx - 1 + filtered.length) % filtered.length;
      renderList();
    } else if (e.key === "Enter" && filtered[activeIdx]) {
      e.preventDefault();
      const target = filtered[activeIdx];
      closeJumpPopup();
      target.onSelect();
    }
  };

  pop.append(filterInput, list);
  document.body.append(pop);
  jumpPopupEl = pop;
  renderList();
  requestAnimationFrame(() => filterInput.focus());
}
