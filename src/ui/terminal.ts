import { icons } from "../icons";
import { api } from "../ipc";
import { allDiagnostics, basename, notify, resolveWorkspacePath, state } from "../state";
import type { TerminalEvent } from "../types";

let debugSplitWidth = 250;

export interface DebugAreaCallbacks {
  onJumpToLocation: (path: string, line: number, col: number) => void;
}

export function renderDebugArea(cb: DebugAreaCallbacks): HTMLElement {
  const drawer = document.createElement("section");
  drawer.className = "debug-area" + (state.debugOpen ? "" : " collapsed");

  const strip = document.createElement("div");
  strip.className = "debug-strip";

  const collapseBtn = document.createElement("button");
  collapseBtn.type = "button";
  collapseBtn.className = "mini-icon-btn";
  collapseBtn.title = "Collapse Debug Area (Ctrl+Shift+Y)";
  collapseBtn.innerHTML = icons.chevDown();
  collapseBtn.onclick = () => {
    state.debugOpen = false;
    notify();
  };

  const statePill = document.createElement("span");
  const statusKind = state.taskRunning
    ? "running"
    : state.taskExitCode === 0
      ? "ok"
      : state.taskExitCode !== null
        ? "error"
        : "idle";
  statePill.className = `debug-state-pill ${statusKind}`;
  const dot = document.createElement("span");
  dot.className =
    "status-dot" +
    (state.taskRunning
      ? " running"
      : state.taskExitCode !== null && state.taskExitCode !== 0
        ? " error"
        : "");
  const label = document.createElement("span");
  label.textContent = state.taskRunning
    ? "Running"
    : state.taskExitCode === 0
      ? "Succeeded"
      : state.taskExitCode !== null
        ? `Failed (${state.taskExitCode})`
        : "Idle";
  statePill.append(dot, label);

  const filterTrack = document.createElement("div");
  filterTrack.className = "debug-filter-track";
  const levels: { id: typeof state.debugFilterLevel; label: string }[] = [
    { id: "all", label: "All" },
    { id: "stdout", label: "Output" },
    { id: "stderr", label: "Errors" },
    { id: "status", label: "Status" },
  ];
  for (const lv of levels) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "debug-filter-chip" + (state.debugFilterLevel === lv.id ? " active" : "");
    chip.textContent = lv.label;
    chip.onclick = () => {
      state.debugFilterLevel = lv.id;
      notify();
    };
    filterTrack.append(chip);
  }

  const originSel = document.createElement("select");
  originSel.className = "debug-source-select";
  originSel.title = "Filter Output Origin";
  for (const o of [
    { id: "all", label: "All Sources" },
    { id: "task", label: "Build & Run" },
    { id: "shell", label: "Shell" },
  ] as const) {
    const opt = document.createElement("option");
    opt.value = o.id;
    opt.textContent = o.label;
    if (state.debugFilterOrigin === o.id) opt.selected = true;
    originSel.append(opt);
  }
  originSel.onchange = () => {
    state.debugFilterOrigin = originSel.value as typeof state.debugFilterOrigin;
    notify();
  };

  strip.append(collapseBtn, statePill, filterTrack, originSel);

  const spacer = document.createElement("div");
  spacer.className = "toolbar-spacer";
  strip.append(spacer);

  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = "mini-icon-btn";
  clearBtn.title = "Clear Console (Ctrl+K)";
  clearBtn.innerHTML = icons.trash();
  clearBtn.onclick = () => {
    state.terminalLines = [];
    notify();
  };
  strip.append(clearBtn);
  drawer.append(strip);

  const body = document.createElement("div");
  body.className = "debug-body";

  const vars = document.createElement("div");
  vars.className = "debug-vars";
  vars.style.width = `${debugSplitWidth}px`;

  const diags = allDiagnostics();
  const errCount = diags.filter((d) => d.severity === "error").length;
  const warnCount = diags.filter((d) => d.severity === "warning").length;

  const varRows: [string, string, string?][] = [
    ["State", label.textContent ?? "Idle"],
    ["Command", state.config.runCommand || "—"],
    ["Working Dir", state.workspace ? basename(state.workspace) : "None", state.workspace ?? undefined],
    ["Exit Code", state.taskExitCode === null ? "—" : String(state.taskExitCode)],
    ["Errors", String(errCount)],
    ["Warnings", String(warnCount)],
    ["Breakpoints", String(state.breakpoints.filter((b) => b.enabled).length)],
    ["Branch", state.git.current || "—"],
  ];

  const varTitle = document.createElement("div");
  varTitle.className = "debug-vars-title";
  varTitle.textContent = "Process State";
  vars.append(varTitle);

  for (const [k, v, fullTitle] of varRows) {
    const row = document.createElement("div");
    row.className = "debug-kv-row";
    const toneClass =
      k === "Errors" && Number(v) > 0
        ? " err"
        : k === "Warnings" && Number(v) > 0
          ? " warn"
          : "";
    row.innerHTML = `<span class="k">${k}</span><span class="v${toneClass}" title="${escapeAttr(fullTitle ?? v)}">${escapeText(v)}</span>`;
    vars.append(row);
  }

  const splitter = document.createElement("div");
  splitter.className = "split-divider horizontal";
  splitter.onmousedown = (e) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = debugSplitWidth;
    const onMove = (ev: MouseEvent) => {
      debugSplitWidth = Math.max(160, Math.min(480, startW + (ev.clientX - startX)));
      vars.style.width = `${debugSplitWidth}px`;
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const consoleCol = document.createElement("div");
  consoleCol.className = "debug-console-col";

  const out = document.createElement("div");
  out.className = "debug-output";
  out.id = "debug-console-output";

  const lines = state.terminalLines.filter((line) => {
    if (state.debugFilterLevel !== "all" && line.stream !== state.debugFilterLevel) return false;
    if (state.debugFilterOrigin !== "all" && line.source !== state.debugFilterOrigin) return false;
    return true;
  });

  if (lines.length === 0) {
    const empty = document.createElement("div");
    empty.className = "debug-output-empty";
    empty.textContent =
      state.terminalLines.length === 0
        ? "No output yet. Run a task or enter a shell command below."
        : "No lines match the current filter.";
    out.append(empty);
  } else {
    for (const line of lines) {
      out.append(buildConsoleLine(line, cb));
    }
  }
  consoleCol.append(out);

  const inputWrap = document.createElement("div");
  inputWrap.className = "debug-input-wrap";
  const inputRow = document.createElement("div");
  inputRow.className = "debug-input-row";
  const prompt = document.createElement("span");
  prompt.className = "debug-prompt";
  prompt.innerHTML = icons.chevRight();

  const input = document.createElement("input");
  input.type = "text";
  input.placeholder = state.workspace ? "Run Shell Command…" : "Open a Folder First";
  input.disabled = !state.workspace;
  input.onkeydown = async (e) => {
    if (e.key !== "Enter") return;
    const cmd = input.value.trim();
    if (!cmd) return;
    input.value = "";
    const ev: TerminalEvent = { stream: "status", data: `> ${cmd}`, source: "shell", timestamp: Date.now() };
    state.terminalLines.push(ev);
    appendDebugLine(ev, cb);
    try {
      await api.terminalInput(cmd);
    } catch (err) {
      const errEv: TerminalEvent = { stream: "stderr", data: String(err), source: "shell", timestamp: Date.now() };
      state.terminalLines.push(errEv);
      appendDebugLine(errEv, cb);
    }
  };
  inputRow.append(prompt, input);
  inputWrap.append(inputRow);
  consoleCol.append(inputWrap);

  body.append(vars, splitter, consoleCol);
  drawer.append(body);

  requestAnimationFrame(() => {
    out.scrollTop = out.scrollHeight;
  });

  return drawer;
}

export function appendDebugLine(line: TerminalEvent, cb: DebugAreaCallbacks): void {
  const out = document.getElementById("debug-console-output");
  if (!out) return;
  if (state.debugFilterLevel !== "all" && line.stream !== state.debugFilterLevel) return;
  if (state.debugFilterOrigin !== "all" && line.source !== state.debugFilterOrigin) return;
  out.querySelector(".debug-output-empty")?.remove();
  out.append(buildConsoleLine(line, cb));
  out.scrollTop = out.scrollHeight;
}

function buildConsoleLine(line: TerminalEvent, cb: DebugAreaCallbacks): HTMLElement {
  const row = document.createElement("div");
  row.className = `console-line ${line.stream}`;

  const text = line.data;
  const locRe = /([A-Za-z0-9_./\\-]+\.[A-Za-z0-9]+)(?::(\d+)(?::(\d+))?|\((\d+),(\d+)\))/g;
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  let matched = false;

  while ((m = locRe.exec(text)) !== null) {
    matched = true;
    if (m.index > lastIdx) {
      row.append(document.createTextNode(text.slice(lastIdx, m.index)));
    }
    const rawPath = m[1];
    const ln = Number(m[2] || m[4] || 1);
    const col = Number(m[3] || m[5] || 1);
    const link = document.createElement("span");
    link.className = "console-link";
    link.textContent = m[0];
    link.onclick = () => cb.onJumpToLocation(resolveWorkspacePath(state.workspace, rawPath), ln, col);
    row.append(link);
    lastIdx = m.index + m[0].length;
  }

  if (!matched) {
    row.textContent = text;
  } else if (lastIdx < text.length) {
    row.append(document.createTextNode(text.slice(lastIdx)));
  }

  return row;
}

function escapeText(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeAttr(str: string): string {
  return escapeText(str).replace(/"/g, "&quot;");
}
