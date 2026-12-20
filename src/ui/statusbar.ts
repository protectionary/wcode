import { icons } from "../icons";
import { activeProvider, getColorScheme, notify, state, toggleColorScheme } from "../state";
import { closeAnyPopover } from "./agent";

export interface StatusBarCallbacks {
  onToggleTerminal: () => void;
  onCheckoutBranch: (branch: string) => void;
}

let branchPopover: HTMLElement | null = null;

function closeBranchPopover(): void {
  if (!branchPopover) return;
  branchPopover.remove();
  branchPopover = null;
}

export function renderStatusBar(cb: StatusBarCallbacks): HTMLElement {
  const bar = document.createElement("footer");
  bar.className = "statusbar";

  const termBtn = document.createElement("button");
  termBtn.className = "status-btn" + (state.terminalOpen ? " active" : "");
  termBtn.title = "Toggle Embedded Terminal (Ctrl+`)";
  termBtn.innerHTML = icons.terminal();
  termBtn.onclick = cb.onToggleTerminal;
  bar.append(termBtn);

  const prov = activeProvider();
  if (prov) {
    const provInfo = document.createElement("span");
    provInfo.style.color = "var(--fg-secondary)";
    provInfo.style.overflow = "hidden";
    provInfo.style.textOverflow = "ellipsis";
    provInfo.style.whiteSpace = "nowrap";
    provInfo.textContent = prov.kind === "acp" ? `ACP · ${prov.command}` : prov.model || prov.kind.toUpperCase();
    bar.append(provInfo);
  }

  const spacer = document.createElement("div");
  spacer.className = "status-spacer";
  bar.append(spacer);

  if (state.activeTabPath) {
    const cursor = document.createElement("span");
    cursor.textContent = `Ln ${state.cursor.line}, Col ${state.cursor.col}`;
    cursor.style.fontVariantNumeric = "tabular-nums";
    bar.append(cursor);

    const tabSize = document.createElement("span");
    tabSize.textContent = "Spaces: 2";
    tabSize.style.color = "var(--fg-secondary)";
    bar.append(tabSize);

    const encoding = document.createElement("span");
    encoding.textContent = "UTF-8";
    encoding.style.color = "var(--fg-secondary)";
    bar.append(encoding);
  }

  if (state.git.current) {
    const gitBtn = document.createElement("button");
    gitBtn.className = "status-btn";
    gitBtn.title = "Switch Git Branch";
    gitBtn.innerHTML = `${icons.gitBranch()}<span>${escapeText(state.git.current)}${state.git.dirty ? " *" : ""}</span>`;
    gitBtn.onclick = (e) => {
      e.stopPropagation();
      openBranchMenu(gitBtn, cb);
    };
    bar.append(gitBtn);
  }

  const themeBtn = document.createElement("button");
  const isLight = getColorScheme() === "light";
  themeBtn.className = "status-btn";
  themeBtn.title = isLight ? "Switch to Dark Mode" : "Switch to Light Mode";
  themeBtn.innerHTML = isLight ? icons.moon() : icons.sun();
  themeBtn.onclick = () => toggleColorScheme();
  bar.append(themeBtn);

  const inspBtn = document.createElement("button");
  inspBtn.className = "status-btn" + (state.inspectorOpen ? " active" : "");
  inspBtn.title = "Toggle Inspector";
  inspBtn.innerHTML = icons.sidebarRight();
  inspBtn.onclick = () => {
    state.inspectorOpen = !state.inspectorOpen;
    notify();
  };
  bar.append(inspBtn);

  return bar;
}

function openBranchMenu(anchor: HTMLElement, cb: StatusBarCallbacks): void {
  closeAnyPopover();
  if (branchPopover) {
    closeBranchPopover();
    return;
  }

  const rect = anchor.getBoundingClientRect();
  const pop = document.createElement("div");
  pop.className = "popover";
  pop.style.bottom = `${window.innerHeight - rect.top + 6}px`;
  pop.style.right = `${Math.max(8, window.innerWidth - rect.right)}px`;

  const lbl = document.createElement("div");
  lbl.className = "popover-label";
  lbl.textContent = "Branches";
  pop.append(lbl);

  for (const branch of state.git.branches) {
    const item = document.createElement("button");
    item.className = "popover-item" + (branch === state.git.current ? " active" : "");
    item.innerHTML = `${icons.gitBranch()}<span style="flex:1">${escapeText(branch)}</span>${branch === state.git.current ? icons.check() : ""}`;
    item.onclick = () => {
      closeBranchPopover();
      if (branch !== state.git.current) cb.onCheckoutBranch(branch);
    };
    pop.append(item);
  }

  document.body.append(pop);
  branchPopover = pop;

  const dismiss = (e: MouseEvent) => {
    if (!pop.contains(e.target as Node)) {
      closeBranchPopover();
      window.removeEventListener("click", dismiss);
    }
  };
  requestAnimationFrame(() => window.addEventListener("click", dismiss));
}

function escapeText(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
