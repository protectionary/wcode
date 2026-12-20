import { icons } from "../icons";
import { activeFileBuffer, notify, state } from "../state";
import { showAnchoredMenu } from "./menu";

export interface StatusBarCallbacks {
  onToggleDebug: () => void;
  onCheckoutBranch: (branch: string) => void;
}

export function renderStatusBar(cb: StatusBarCallbacks): HTMLElement {
  const bar = document.createElement("footer");
  bar.className = "statusbar";

  const bpBtn = document.createElement("button");
  bpBtn.type = "button";
  bpBtn.className = "status-btn status-bp-btn" + (state.breakpoints.some((b) => b.enabled) ? " active" : "");
  bpBtn.title = "Breakpoints Navigator (Ctrl+8)";
  bpBtn.innerHTML = icons.breakpoint();
  bpBtn.onclick = () => {
    state.sidebarOpen = true;
    state.sidebarMode = "navigators";
    state.navigatorTab = "breakpoints";
    notify();
  };
  bar.append(bpBtn);

  const spacer = document.createElement("div");
  spacer.className = "status-spacer";
  bar.append(spacer);

  const buf = activeFileBuffer();
  if (buf) {
    const cursor = document.createElement("span");
    cursor.className = "status-cursor";
    cursor.textContent = `Line: ${state.cursor.line} Col: ${state.cursor.col}`;
    bar.append(cursor);
  }

  if (state.git.current) {
    const branchBtn = document.createElement("button");
    branchBtn.type = "button";
    branchBtn.className = "status-branch-btn";
    branchBtn.title = "Switch Git Branch";
    branchBtn.innerHTML = `${icons.gitBranch()}<span>${escapeText(state.git.current)}${state.git.dirty ? " *" : ""}</span>`;
    branchBtn.onclick = (e) => {
      e.stopPropagation();
      const entries = state.git.branches.map((branch) => ({
        label: branch,
        checked: branch === state.git.current,
        onClick: () => {
          if (branch !== state.git.current) cb.onCheckoutBranch(branch);
        },
      }));
      showAnchoredMenu(branchBtn, entries, { title: "Branches", above: true, alignRight: true, minWidth: 220 });
    };
    bar.append(branchBtn);
  }

  const debugBtn = document.createElement("button");
  debugBtn.type = "button";
  debugBtn.className = "status-btn" + (state.debugOpen ? " active" : "");
  debugBtn.title = "Toggle Debug Area (Ctrl+Shift+Y)";
  debugBtn.innerHTML = icons.panelBottom();
  debugBtn.onclick = cb.onToggleDebug;
  bar.append(debugBtn);

  return bar;
}

function escapeText(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
