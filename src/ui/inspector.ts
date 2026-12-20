import { countDiffStats } from "../diff";
import { icons } from "../icons";
import { activeConversation, activeProvider, basename, notify, state } from "../state";
import { renderAgentPanel, type AgentCallbacks } from "./agent";
import { renderDiffCard } from "./diff_card";

export interface InspectorCallbacks {
  agent: AgentCallbacks;
  onOpenAppearance: () => void;
  onOpenProviders: () => void;
}

export function renderInspector(cb: InspectorCallbacks): HTMLElement {
  const aside = document.createElement("aside");
  aside.className = "inspector" + (state.inspectorOpen ? "" : " collapsed");

  const tabs = document.createElement("div");
  tabs.className = "sidebar-subbar";
  tabs.style.padding = "0 10px";

  const agentBtn = document.createElement("button");
  agentBtn.className = "sidebar-icon-tab" + (state.inspectorMode === "agent" ? " active" : "");
  agentBtn.title = "Coding Assistant";
  agentBtn.style.width = "auto";
  agentBtn.style.padding = "0 8px";
  agentBtn.style.gap = "5px";
  agentBtn.innerHTML = `${icons.sparkles()}<span>Agent</span>`;
  agentBtn.onclick = () => {
    state.inspectorMode = "agent";
    notify();
  };

  const conv = activeConversation();
  const diffItems = conv.items.filter((it) => it.kind === "diff");
  const pendingCount = diffItems.filter((it) => !it.status || it.status === "pending").length;

  const changesBtn = document.createElement("button");
  changesBtn.className = "sidebar-icon-tab" + (state.inspectorMode === "changes" ? " active" : "");
  changesBtn.title = "Review Changes";
  changesBtn.style.width = "auto";
  changesBtn.style.padding = "0 8px";
  changesBtn.style.gap = "5px";
  changesBtn.innerHTML = `${icons.diff()}<span>Changes</span>${diffItems.length > 0 ? `<span class="tab-badge${pendingCount > 0 ? " pending" : ""}">${diffItems.length}</span>` : ""}`;
  changesBtn.onclick = () => {
    state.inspectorMode = "changes";
    notify();
  };

  const infoBtn = document.createElement("button");
  infoBtn.className = "sidebar-icon-tab" + (state.inspectorMode === "info" ? " active" : "");
  infoBtn.title = "File Inspector";
  infoBtn.style.width = "auto";
  infoBtn.style.padding = "0 8px";
  infoBtn.style.gap = "5px";
  infoBtn.innerHTML = `${icons.info()}<span>Info</span>`;
  infoBtn.onclick = () => {
    state.inspectorMode = "info";
    notify();
  };

  tabs.append(agentBtn, changesBtn, infoBtn);
  aside.append(tabs);

  if (state.inspectorMode === "agent") {
    aside.append(renderAgentPanel(cb.agent));
    return aside;
  }

  if (state.inspectorMode === "changes") {
    const scroll = document.createElement("div");
    scroll.className = "sidebar-scroll changes-panel";

    if (diffItems.length === 0) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.style.padding = "28px 16px";
      empty.textContent = "No edits proposed in this conversation yet.";
      scroll.append(empty);
      aside.append(scroll);
      return aside;
    }

    let totalAdd = 0;
    let totalDel = 0;
    for (const item of diffItems) {
      const s = countDiffStats(item.oldContent ?? "", item.newContent ?? "");
      totalAdd += s.added;
      totalDel += s.removed;
    }

    const head = document.createElement("div");
    head.className = "changes-header";
    const summary = document.createElement("div");
    summary.className = "changes-totals";
    summary.innerHTML = `<span>${diffItems.length} ${diffItems.length === 1 ? "file" : "files"}</span><span style="color:var(--diff-add-fg)">+${totalAdd}</span><span style="color:var(--diff-del-fg)">-${totalDel}</span>`;

    const bulk = document.createElement("div");
    bulk.className = "changes-bulk";
    const actionable = diffItems.filter((it) => !it.status || it.status === "pending" || it.status === "applied");
    if (actionable.length > 0) {
      const acceptAll = document.createElement("button");
      acceptAll.className = "btn-pill-sm primary";
      acceptAll.textContent = pendingCount > 0 ? "Accept All" : "Keep All";
      acceptAll.onclick = () => {
        for (const item of actionable) {
          cb.agent.diff.onAccept(item);
        }
      };
      const rejectAll = document.createElement("button");
      rejectAll.className = "btn-pill-sm";
      rejectAll.textContent = pendingCount > 0 ? "Reject All" : "Revert All";
      rejectAll.onclick = () => {
        for (const item of actionable) {
          cb.agent.diff.onReject(item);
        }
      };
      bulk.append(acceptAll, rejectAll);
    }
    head.append(summary, bulk);
    scroll.append(head);

    for (const item of diffItems) {
      scroll.append(renderDiffCard(item, cb.agent.diff));
    }

    aside.append(scroll);
    return aside;
  }

  const scroll = document.createElement("div");
  scroll.className = "sidebar-scroll";
  scroll.style.padding = "0";

  const tab = state.tabs.find((t) => t.path === state.activeTabPath);
  const prov = activeProvider();

  const fileSec = document.createElement("div");
  fileSec.className = "inspector-section";
  fileSec.innerHTML = `<div class="inspector-label">File</div>`;
  fileSec.append(
    kv("Name", tab ? tab.name : "None"),
    kv("Workspace", state.workspace ? basename(state.workspace) : "None"),
    kv("Length", tab ? `${tab.content.length} chars` : "—"),
    kv("Status", tab ? (tab.dirty ? "Modified" : "Saved") : "—"),
  );
  scroll.append(fileSec);

  const diagSec = document.createElement("div");
  diagSec.className = "inspector-section";
  diagSec.innerHTML = `<div class="inspector-label">Diagnostics</div>`;
  diagSec.append(
    kv("Errors", String(state.diagnostics.errors)),
    kv("Warnings", String(state.diagnostics.warnings)),
    kv("Mode", state.config.appearance.quietDiagnostics ? "Quiet" : "Off"),
  );
  scroll.append(diagSec);

  const envSec = document.createElement("div");
  envSec.className = "inspector-section";
  envSec.innerHTML = `<div class="inspector-label">Environment</div>`;
  envSec.append(
    kv("Theme", state.config.appearance.themePreset),
    kv("Glass", state.config.appearance.glassMode),
    kv("Provider", prov ? prov.name : "None"),
  );
  const actions = document.createElement("div");
  actions.className = "card-actions";
  actions.style.marginTop = "6px";
  const aBtn = document.createElement("button");
  aBtn.className = "btn-pill-sm";
  aBtn.textContent = "Appearance";
  aBtn.onclick = cb.onOpenAppearance;
  const pBtn = document.createElement("button");
  pBtn.className = "btn-pill-sm";
  pBtn.textContent = "Providers";
  pBtn.onclick = cb.onOpenProviders;
  actions.append(aBtn, pBtn);
  envSec.append(actions);
  scroll.append(envSec);

  aside.append(scroll);
  return aside;
}

function kv(k: string, v: string): HTMLElement {
  const row = document.createElement("div");
  row.className = "kv-row";
  const ke = document.createElement("span");
  ke.className = "k";
  ke.textContent = k;
  const ve = document.createElement("span");
  ve.className = "v";
  ve.textContent = v;
  ve.title = v;
  row.append(ke, ve);
  return row;
}
