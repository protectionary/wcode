import { icons } from "../icons";
import { api } from "../ipc";
import { notify, state } from "../state";

export function renderTerminalDrawer(): HTMLElement {
  const drawer = document.createElement("div");
  drawer.className = "terminal-drawer" + (state.terminalOpen ? "" : " collapsed");

  const bar = document.createElement("div");
  bar.className = "terminal-bar";

  const label = document.createElement("span");
  label.style.fontWeight = "500";
  label.style.color = "var(--fg-secondary)";
  label.style.display = "inline-flex";
  label.style.alignItems = "center";
  label.style.gap = "5px";
  label.innerHTML = `${icons.terminal()}<span>Console &amp; Terminal</span>`;

  const spacer = document.createElement("div");
  spacer.className = "toolbar-spacer";

  const clear = document.createElement("button");
  clear.className = "sidebar-icon-tab";
  clear.title = "Clear output";
  clear.innerHTML = icons.trash();
  clear.onclick = () => {
    state.terminalLines = [];
    notify();
  };

  const close = document.createElement("button");
  close.className = "sidebar-icon-tab";
  close.title = "Hide terminal (Ctrl+`)";
  close.innerHTML = icons.close();
  close.onclick = () => {
    state.terminalOpen = false;
    notify();
  };

  bar.append(label, spacer, clear, close);
  drawer.append(bar);

  const out = document.createElement("div");
  out.className = "terminal-output";
  out.id = "terminal-output";

  for (const line of state.terminalLines) {
    const row = document.createElement("div");
    row.className = `term-line ${line.stream}`;
    row.textContent = line.data;
    out.append(row);
  }
  drawer.append(out);

  const inputRow = document.createElement("div");
  inputRow.className = "terminal-input-row";
  const prompt = document.createElement("span");
  prompt.style.color = "var(--fg-secondary)";
  prompt.textContent = "PS>";

  const input = document.createElement("input");
  input.type = "text";
  input.placeholder = state.workspace ? "Enter shell command..." : "Open a folder to run shell commands";
  input.disabled = !state.workspace;
  input.onkeydown = async (e) => {
    if (e.key !== "Enter") return;
    const cmd = input.value.trim();
    if (!cmd) return;
    input.value = "";
    state.terminalLines.push({ stream: "status", data: `> ${cmd}`, source: "shell" });
    appendTerminalLine({ stream: "status", data: `> ${cmd}` });
    try {
      await api.terminalInput(cmd);
    } catch (err) {
      state.terminalLines.push({ stream: "stderr", data: String(err), source: "shell" });
      appendTerminalLine({ stream: "stderr", data: String(err) });
    }
  };

  inputRow.append(prompt, input);
  drawer.append(inputRow);

  requestAnimationFrame(() => {
    out.scrollTop = out.scrollHeight;
  });

  return drawer;
}

export function appendTerminalLine(line: { stream: string; data: string }): void {
  const out = document.getElementById("terminal-output");
  if (!out) return;
  const row = document.createElement("div");
  row.className = `term-line ${line.stream}`;
  row.textContent = line.data;
  out.append(row);
  out.scrollTop = out.scrollHeight;
}
