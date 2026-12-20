import { countDiffStats } from "../diff";
import { detectProviderBrand, icons, providerBrandIcon } from "../icons";
import { api } from "../ipc";
import { renderMarkdown } from "../markdown";
import { activeConversation, activeProvider, notify, state } from "../state";
import type { SlashCommand, TranscriptItem } from "../types";
import { renderDiffCard, type DiffCallbacks } from "./diff_card";

export interface AgentCallbacks {
  onSend: (prompt: string) => void;
  onStop: () => void;
  onSwitchProvider: (providerId: string) => void;
  onManageProviders: () => void;
  onRequestCommands: () => void;
  onPermission: (item: TranscriptItem, optionId: string | null, label: string) => void;
  onOpenPlan: () => void;
  onImplementPlan: (approved: boolean) => void;
  diff: DiffCallbacks;
}

let draftText = "";
let openPopoverEl: HTMLElement | null = null;
let slashMenuEl: HTMLElement | null = null;
let slashActiveIndex = 0;
let slashFiltered: SlashCommand[] = [];
let slashComposerEl: HTMLElement | null = null;
let slashTextareaEl: HTMLTextAreaElement | null = null;
let slashRequestCommands: (() => void) | null = null;

export function closeSlashMenu(): void {
  if (!slashMenuEl) return;
  slashMenuEl.remove();
  slashMenuEl = null;
  slashFiltered = [];
  slashActiveIndex = 0;
}

export function refreshSlashMenu(): void {
  if (!slashMenuEl || !slashTextareaEl || !slashComposerEl) return;
  const query = getSlashQuery(slashTextareaEl);
  if (query === null) {
    closeSlashMenu();
    return;
  }
  renderSlashMenuContents(slashComposerEl, slashTextareaEl, query);
}

export function closeAnyPopover(): void {
  closeSlashMenu();
  if (!openPopoverEl) return;
  openPopoverEl.remove();
  openPopoverEl = null;
}

export function renderAgentPanel(cb: AgentCallbacks): HTMLElement {
  const conv = activeConversation();
  const provider = activeProvider();

  const panel = document.createElement("div");
  panel.className = "agent-panel";

  const head = document.createElement("div");
  head.className = "agent-header";

  const titleBlock = document.createElement("div");
  titleBlock.className = "agent-title-block";

  const title = document.createElement("div");
  title.className = "agent-title";
  title.textContent = conv.title;

  const meta = document.createElement("div");
  meta.className = "agent-meta";
  if (conv.status === "streaming" || conv.status === "connecting") {
    const sp = document.createElement("span");
    sp.className = "spinner";
    sp.style.width = "8px";
    sp.style.height = "8px";
    meta.append(sp);
  }
  const metaText = document.createElement("span");
  const rawDetail = conv.statusDetail || "";
  if (rawDetail.startsWith("Connected to ")) {
    metaText.textContent = "Connected";
  } else if (provider && rawDetail === provider.name) {
    metaText.textContent = provider.kind.toUpperCase();
  } else {
    metaText.textContent = rawDetail || (provider ? provider.kind.toUpperCase() : "Ready");
  }
  meta.append(metaText);
  titleBlock.append(title, meta);

  const provBtn = document.createElement("button");
  provBtn.className = "provider-trigger";
  provBtn.title = "Switch provider or model";
  const provHint = `${provider?.name ?? ""} ${provider?.model ?? ""} ${provider?.command ?? ""}`;
  provBtn.innerHTML = `${providerBrandIcon(provHint)}<span>${escapeText(provider?.name ?? "Provider")}</span>${icons.chevDown()}`;
  provBtn.onclick = (e) => {
    e.stopPropagation();
    openProviderPopover(provBtn, cb);
  };

  head.append(titleBlock, provBtn);
  panel.append(head);

  const transcript = document.createElement("div");
  transcript.className = "agent-transcript";
  transcript.id = "agent-transcript";

  if (conv.items.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const p1 = document.createElement("span");
    p1.style.color = "var(--fg-secondary)";
    p1.textContent = "Ask about the open file, or type / to browse commands.";
    empty.append(p1);

    const chips = document.createElement("div");
    chips.className = "quick-chips";
    const quickPrompts = [
      { label: "/plan", text: "/plan " },
      { label: "Explain file", text: "Explain the currently open file and its main responsibilities." },
      { label: "Review changes", text: "Review the current changes and flag any bugs or edge cases." },
      { label: "Fix errors", text: "Check for errors or warnings and propose minimal fixes." },
    ];
    for (const q of quickPrompts) {
      const chip = document.createElement("button");
      chip.className = "quick-chip";
      chip.textContent = q.label;
      chip.onclick = () => {
        if (q.label === "/plan") {
          draftText = q.text;
          ta.value = q.text;
          ta.focus();
          return;
        }
        cb.onSend(q.text);
      };
      chips.append(chip);
    }
    empty.append(chips);
    transcript.append(empty);
  } else {
    for (const item of conv.items) {
      transcript.append(renderTranscriptItem(item, cb));
    }
  }

  panel.append(transcript);

  if (conv.planMarkdown.trim().length > 0 && conv.planApproved === null) {
    const bar = document.createElement("div");
    bar.className = "plan-approval-bar";
    const span = document.createElement("span");
    span.textContent = "Implement the plan?";
    const yes = document.createElement("button");
    yes.className = "btn-pill-sm primary";
    yes.textContent = "Yes";
    yes.onclick = () => cb.onImplementPlan(true);
    const no = document.createElement("button");
    no.className = "btn-pill-sm";
    no.textContent = "No";
    no.onclick = () => cb.onImplementPlan(false);
    bar.append(span, yes, no);
    panel.append(bar);
  }

  const wrap = document.createElement("div");
  wrap.className = "composer-wrap";

  const diffItems = conv.items.filter((it) => it.kind === "diff");
  if (diffItems.length > 0) {
    let added = 0;
    let removed = 0;
    for (const d of diffItems) {
      const s = countDiffStats(d.oldContent ?? "", d.newContent ?? "");
      added += s.added;
      removed += s.removed;
    }
    const strip = document.createElement("div");
    strip.className = "changes-summary-bar";
    const info = document.createElement("span");
    info.innerHTML = `${diffItems.length} ${diffItems.length === 1 ? "file" : "files"} changed · <span style="color:var(--diff-add-fg)">+${added}</span> <span style="color:var(--diff-del-fg)">-${removed}</span>`;
    const reviewBtn = document.createElement("button");
    reviewBtn.className = "btn-pill-sm";
    reviewBtn.textContent = "Review";
    reviewBtn.onclick = () => {
      state.inspectorMode = "changes";
      notify();
    };
    strip.append(info, reviewBtn);
    wrap.append(strip);
  }

  const composer = document.createElement("div");
  composer.className = "composer";
  composer.style.position = "relative";

  const ta = document.createElement("textarea");
  ta.id = "agent-composer-input";
  ta.placeholder = state.workspace
    ? "Ask or type / for commands..."
    : "Open a folder or type / for commands...";
  ta.value = draftText;
  ta.rows = 2;

  slashComposerEl = composer;
  slashTextareaEl = ta;
  slashRequestCommands = cb.onRequestCommands;

  ta.oninput = () => {
    draftText = ta.value;
    ta.style.height = "auto";
    ta.style.height = `${Math.min(120, Math.max(36, ta.scrollHeight))}px`;
    const query = getSlashQuery(ta);
    if (query !== null) {
      updateSlashMenu(composer, ta, query, cb.onRequestCommands);
    } else {
      closeSlashMenu();
    }
  };
  ta.onclick = () => {
    const query = getSlashQuery(ta);
    if (query !== null) {
      updateSlashMenu(composer, ta, query, cb.onRequestCommands);
    } else {
      closeSlashMenu();
    }
  };
  ta.onkeydown = (e) => {
    if (slashMenuEl && slashFiltered.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        slashActiveIndex = (slashActiveIndex + 1) % slashFiltered.length;
        const query = getSlashQuery(ta) ?? "";
        renderSlashMenuContents(composer, ta, query);
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        slashActiveIndex = (slashActiveIndex - 1 + slashFiltered.length) % slashFiltered.length;
        const query = getSlashQuery(ta) ?? "";
        renderSlashMenuContents(composer, ta, query);
        return;
      }
      if (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey)) {
        e.preventDefault();
        const chosen = slashFiltered[slashActiveIndex];
        if (chosen) applySlashCommand(ta, chosen);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeSlashMenu();
        return;
      }
    }
    if (e.key === "Escape" && slashMenuEl) {
      e.preventDefault();
      e.stopPropagation();
      closeSlashMenu();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      closeSlashMenu();
      const val = draftText.trim();
      if (!val || conv.status === "streaming" || conv.status === "connecting") return;
      draftText = "";
      ta.value = "";
      cb.onSend(val);
    }
  };

  const bar = document.createElement("div");
  bar.className = "composer-bar";

  const hint = document.createElement("div");
  hint.className = "composer-hint";
  const slashBtn = document.createElement("button");
  slashBtn.className = "btn-pill-sm";
  slashBtn.title = "Browse slash commands";
  slashBtn.textContent = "/";
  slashBtn.onclick = (e) => {
    e.stopPropagation();
    if (!draftText.startsWith("/")) {
      draftText = `/${draftText}`;
      ta.value = draftText;
    }
    ta.focus();
    ta.setSelectionRange(1, 1);
    updateSlashMenu(composer, ta, "", cb.onRequestCommands);
  };
  const planChip = document.createElement("button");
  planChip.className = "btn-pill-sm";
  planChip.textContent = "/plan";
  planChip.onclick = () => {
    if (!draftText.startsWith("/plan ")) {
      draftText = `/plan ${draftText}`;
      ta.value = draftText;
    }
    closeSlashMenu();
    ta.focus();
  };
  const modelBtn = document.createElement("button");
  modelBtn.className = "btn-pill-sm composer-model-btn";
  modelBtn.title = provider?.model || "Choose model";
  const activeModelLabel = provider?.model
    ? formatModelButtonLabel(provider.model)
    : (provider?.kind === "acp" ? provider.command : "Select model");
  const modelHint = `${provider?.name ?? ""} ${provider?.model ?? ""} ${provider?.command ?? ""}`;
  modelBtn.innerHTML = `${providerBrandIcon(modelHint)}<span class="composer-model-label">${escapeText(activeModelLabel)}</span>${icons.chevDown()}`;
  modelBtn.onclick = (e) => {
    e.stopPropagation();
    openModelPopover(modelBtn);
  };
  hint.append(slashBtn, planChip, modelBtn);

  const isBusy = conv.status === "streaming" || conv.status === "connecting";
  const sendBtn = document.createElement("button");
  sendBtn.className = "composer-send" + (isBusy ? " stop" : "");
  sendBtn.title = isBusy ? "Stop" : "Send (Enter)";
  sendBtn.innerHTML = isBusy ? icons.stop() : icons.arrowUp();
  sendBtn.onclick = () => {
    if (isBusy) {
      cb.onStop();
      return;
    }
    const val = draftText.trim();
    if (!val) return;
    draftText = "";
    ta.value = "";
    cb.onSend(val);
  };

  bar.append(hint, sendBtn);
  composer.append(ta, bar);
  wrap.append(composer);
  panel.append(wrap);

  requestAnimationFrame(() => {
    transcript.scrollTop = transcript.scrollHeight;
  });

  return panel;
}

function renderTranscriptItem(item: TranscriptItem, cb: AgentCallbacks): HTMLElement {
  switch (item.kind) {
    case "user": {
      const el = document.createElement("div");
      el.className = "msg-user";
      el.textContent = item.text ?? "";
      return el;
    }
    case "assistant": {
      const el = document.createElement("div");
      el.className = "msg-assistant";
      el.dataset.itemId = item.id;
      if (item.thought) {
        const th = document.createElement("div");
        th.className = "msg-thought";
        th.textContent = item.thought;
        el.append(th);
      }
      const md = document.createElement("div");
      md.className = "md";
      md.innerHTML = renderMarkdown(item.text || "");
      el.append(md);
      return el;
    }
    case "tool": {
      const card = document.createElement("div");
      card.className = "card";
      const head = document.createElement("div");
      head.className = "card-head";
      head.innerHTML = `${icons.code()}<span>${escapeText(item.title || "Tool call")}</span>`;
      const badge = document.createElement("span");
      badge.className = "badge";
      badge.textContent = item.status || "running";
      head.append(badge);
      card.append(head);
      if (item.detail) {
        const body = document.createElement("div");
        body.className = "card-body";
        body.textContent = item.detail.slice(0, 500);
        card.append(body);
      }
      return card;
    }
    case "diff":
      return renderDiffCard(item, cb.diff);
    case "permission": {
      const card = document.createElement("div");
      card.className = "card";
      const head = document.createElement("div");
      head.className = "card-head";
      head.innerHTML = `${icons.warning()}<span>${escapeText(item.title || "Permission required")}</span>`;
      card.append(head);

      if (item.detail) {
        const body = document.createElement("div");
        body.className = "card-body";
        body.textContent = item.detail.slice(0, 400);
        card.append(body);
      }

      const actions = document.createElement("div");
      actions.className = "card-actions";
      if (item.resolvedLabel) {
        const done = document.createElement("span");
        done.className = "badge";
        done.textContent = item.resolvedLabel;
        actions.append(done);
      } else {
        for (const opt of item.options ?? []) {
          const btn = document.createElement("button");
          const isAllow = opt.kind.includes("allow");
          btn.className = "btn-pill-sm" + (isAllow ? " primary" : "");
          btn.textContent = opt.label;
          btn.onclick = () => cb.onPermission(item, opt.id, opt.label);
          actions.append(btn);
        }
        const cancel = document.createElement("button");
        cancel.className = "btn-pill-sm";
        cancel.textContent = "Cancel";
        cancel.onclick = () => cb.onPermission(item, null, "Cancelled");
        actions.append(cancel);
      }
      card.append(actions);
      return card;
    }
    case "plan_ref": {
      const btn = document.createElement("button");
      btn.className = "card";
      btn.style.cursor = "pointer";
      btn.style.textAlign = "left";
      const head = document.createElement("div");
      head.className = "card-head";
      head.innerHTML = `${icons.planDoc()}<span>${escapeText(item.title || "Implementation Plan")}</span>`;
      const badge = document.createElement("span");
      badge.className = "badge";
      badge.textContent = "Open Plan";
      head.append(badge);
      btn.append(head);
      btn.onclick = cb.onOpenPlan;
      return btn;
    }
    case "error": {
      const card = document.createElement("div");
      card.className = "card card-error";
      const head = document.createElement("div");
      head.className = "card-head";
      const label = item.statusCode ? `Error ${item.statusCode}` : "Error";
      head.innerHTML = `${icons.errorCircle()}<span>${label}</span>`;
      card.append(head);
      const body = document.createElement("div");
      body.className = "card-body";
      body.textContent = item.text || "Request failed";
      card.append(body);
      return card;
    }
  }
}

export function patchStreamingAssistantItem(item: TranscriptItem): boolean {
  const transcript = document.getElementById("agent-transcript");
  if (!transcript) return false;
  const node = transcript.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(item.id)}"]`);
  if (!node) return false;
  let th = node.querySelector<HTMLElement>(".msg-thought");
  if (item.thought) {
    if (!th) {
      th = document.createElement("div");
      th.className = "msg-thought";
      node.prepend(th);
    }
    th.textContent = item.thought;
  }
  const md = node.querySelector<HTMLElement>(".md");
  if (md) md.innerHTML = renderMarkdown(item.text || "");
  transcript.scrollTop = transcript.scrollHeight;
  return true;
}

function openProviderPopover(anchor: HTMLElement, cb: AgentCallbacks): void {
  if (openPopoverEl) {
    closeAnyPopover();
    return;
  }
  const rect = anchor.getBoundingClientRect();
  const pop = document.createElement("div");
  pop.className = "popover";
  pop.style.top = `${rect.bottom + 6}px`;
  pop.style.right = `${Math.max(8, window.innerWidth - rect.right)}px`;

  const label = document.createElement("div");
  label.className = "popover-label";
  label.textContent = "Provider Profiles";
  pop.append(label);

  for (const p of state.config.providers) {
    const item = document.createElement("button");
    item.className = "popover-item" + (p.id === state.config.activeProviderId ? " active" : "");
    const meta = p.kind === "acp" ? `${p.command} ${p.args.join(" ")}`.trim() : p.model || p.baseUrl;
    const brandHint = `${p.name} ${p.model} ${p.baseUrl} ${p.command}`;
    item.innerHTML = `${providerBrandIcon(brandHint)}<div style="flex:1;min-width:0;display:flex;flex-direction:column"><span style="font-weight:500">${escapeText(p.name)}</span><span style="font-size:10px;color:var(--fg-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeText(p.kind.toUpperCase())} · ${escapeText(meta)}</span></div>${p.id === state.config.activeProviderId ? icons.check() : ""}`;
    item.onclick = () => {
      closeAnyPopover();
      cb.onSwitchProvider(p.id);
    };
    pop.append(item);
  }

  const sep = document.createElement("div");
  sep.className = "popover-sep";
  pop.append(sep);

  const manage = document.createElement("button");
  manage.className = "popover-item";
  manage.innerHTML = `${icons.settings()}<span>Add / Edit Providers...</span>`;
  manage.onclick = () => {
    closeAnyPopover();
    cb.onManageProviders();
  };
  pop.append(manage);

  const stopProc = document.createElement("button");
  stopProc.className = "popover-item";
  stopProc.innerHTML = `${icons.stop()}<span>Terminate Active Agent Process</span>`;
  stopProc.onclick = async () => {
    closeAnyPopover();
    await api.agentSwitchProvider();
    const conv = activeConversation();
    conv.status = "idle";
    conv.statusDetail = "Stopped";
    notify();
  };
  pop.append(stopProc);

  document.body.append(pop);
  openPopoverEl = pop;
}

const MODEL_PRESETS: Record<string, string[]> = {
  claude: ["claude-sonnet-4-20250514", "claude-opus-4-20250514", "claude-3-7-sonnet-latest", "claude-3-5-haiku-latest"],
  grok: ["grok-3", "grok-3-mini", "grok-2-latest"],
  gemini: ["gemini-2.5-pro", "gemini-2.5-flash", "gemini-2.0-flash"],
  openai: ["gpt-4.1", "gpt-4o", "o3-mini", "o4-mini"],
  deepseek: ["deepseek-chat", "deepseek-reasoner"],
  antigravity: [
    "Gemini Helium (XHigh)",
    "Gemini Helium (High)",
    "Gemini Helium (Medium)",
    "Gemini Helium (Low)",
    "Gemini Hydrogen (XHigh)",
    "Gemini Hydrogen (High)",
    "Gemini Hydrogen (Medium)",
    "Gemini Hydrogen (Low)",
    "gemini-2.5-pro",
    "gemini-2.5-flash",
    "claude-sonnet-4-20250514",
    "claude-opus-4-20250514",
  ],
};

const EFFORT_ORDER = ["Low", "Medium", "High", "XHigh"] as const;
const EFFORT_RE = /\s*\((low|medium|high|xhigh)\)\s*$/i;

function normalizeEffort(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower === "xhigh") return "XHigh";
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function parseModelVariant(modelId: string): { base: string; effort: string | null } {
  const match = modelId.match(EFFORT_RE);
  if (!match) return { base: modelId, effort: null };
  return {
    base: modelId.slice(0, match.index).trim(),
    effort: normalizeEffort(match[1]),
  };
}

function formatModelLabel(raw: string): string {
  const { base } = parseModelVariant(raw);
  const cleaned = base
    .replace(/-\d{8}$/, "")
    .replace(/-latest$/, "");
  // Keep names that already contain spaces/capitalization (e.g. "Gemini Helium")
  if (cleaned.includes(" ") && /[A-Z]/.test(cleaned)) {
    return cleaned;
  }
  return cleaned
    .split("-")
    .map((part, idx, arr) => {
      if (/^\d+(\.\d+)?$/.test(part)) return part;
      // Join version fragments like claude-3-7-sonnet -> 3.7 elsewhere if needed
      if (part.toLowerCase() === "gpt") return "GPT";
      if (part.length === 0) return part;
      void idx;
      void arr;
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join(" ")
    .replace(/\bClaude (\d+) (\d+)\b/g, "Claude $1.$2");
}

function formatModelButtonLabel(modelId: string): string {
  const { effort } = parseModelVariant(modelId);
  const label = formatModelLabel(modelId).replace(/^Gemini\s+/i, "");
  const shortEffort = effort === "Medium" ? "Med" : effort;
  return shortEffort ? `${label} · ${shortEffort}` : label;
}

interface ModelGroup {
  base: string;
  label: string;
  variants: { modelId: string; effort: string | null }[];
}

function groupModelPresets(presets: string[]): ModelGroup[] {
  const map = new Map<string, ModelGroup>();
  for (const modelId of presets) {
    const { base, effort } = parseModelVariant(modelId);
    let group = map.get(base);
    if (!group) {
      group = { base, label: formatModelLabel(base), variants: [] };
      map.set(base, group);
    }
    group.variants.push({ modelId, effort });
  }
  for (const group of map.values()) {
    if (group.variants.length > 1) {
      group.variants.sort((a, b) => {
        const ai = a.effort ? EFFORT_ORDER.indexOf(a.effort as (typeof EFFORT_ORDER)[number]) : -1;
        const bi = b.effort ? EFFORT_ORDER.indexOf(b.effort as (typeof EFFORT_ORDER)[number]) : -1;
        return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
      });
    }
  }
  return Array.from(map.values());
}

function openModelPopover(anchor: HTMLElement): void {
  const provider = activeProvider();
  if (!provider) return;
  if (openPopoverEl) {
    closeAnyPopover();
    return;
  }
  const rect = anchor.getBoundingClientRect();
  const pop = document.createElement("div");
  pop.className = "popover";
  pop.style.bottom = `${window.innerHeight - rect.top + 6}px`;
  pop.style.left = `${Math.max(8, rect.left)}px`;

  let brand = detectProviderBrand(`${provider.name} ${provider.baseUrl} ${provider.command}`);
  if (brand === "generic") {
    brand = detectProviderBrand(provider.model);
  }
  const presets = MODEL_PRESETS[brand] ?? [
    "claude-sonnet-4-20250514",
    "gemini-2.5-pro",
    "gpt-4.1",
    "grok-3",
    "deepseek-chat",
  ];

  const groups = groupModelPresets(presets);
  const currentParsed = parseModelVariant(provider.model || "");
  let selectedEffort = currentParsed.effort ?? "Medium";

  const renderPopoverContents = () => {
    pop.innerHTML = "";
    const label = document.createElement("div");
    label.className = "popover-label";
    label.textContent = "Models";
    pop.append(label);

    const activeParsed = parseModelVariant(provider.model || "");
    const activeGroup = groups.find((g) => g.base === activeParsed.base);

    for (const group of groups) {
      const isActive = activeParsed.base === group.base;
      const item = document.createElement("button");
      item.className = "popover-item" + (isActive ? " active" : "");
      item.innerHTML = `${providerBrandIcon(group.base)}<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeText(group.label)}</span>${isActive ? icons.check() : ""}`;
      item.onclick = async () => {
        const hasEfforts = group.variants.some((v) => v.effort !== null);
        let nextModelId: string;
        if (hasEfforts) {
          const match =
            group.variants.find((v) => v.effort === selectedEffort) ??
            group.variants.find((v) => v.effort === "Medium") ??
            group.variants[0];
          nextModelId = match.modelId;
          selectedEffort = match.effort ?? selectedEffort;
          provider.model = nextModelId;
          await api.saveConfig(state.config).catch(() => {});
          notify();
          renderPopoverContents();
          return;
        }
        closeAnyPopover();
        provider.model = group.variants[0].modelId;
        await api.saveConfig(state.config).catch(() => {});
        notify();
      };
      pop.append(item);
    }

    const activeHasEfforts = activeGroup && activeGroup.variants.some((v) => v.effort !== null);
    if (activeHasEfforts) {
      const effSep = document.createElement("div");
      effSep.className = "popover-sep";
      pop.append(effSep);

      const effLabel = document.createElement("div");
      effLabel.className = "popover-label";
      effLabel.textContent = "Effort";
      pop.append(effLabel);

      const sw = document.createElement("div");
      sw.className = "effort-switch";
      for (const variant of activeGroup.variants) {
        if (!variant.effort) continue;
        const btn = document.createElement("button");
        btn.className = "effort-btn" + (provider.model === variant.modelId ? " active" : "");
        btn.textContent = variant.effort;
        btn.onclick = async (e) => {
          e.stopPropagation();
          selectedEffort = variant.effort!;
          provider.model = variant.modelId;
          await api.saveConfig(state.config).catch(() => {});
          notify();
          renderPopoverContents();
        };
        sw.append(btn);
      }
      pop.append(sw);
    }

    const sep = document.createElement("div");
    sep.className = "popover-sep";
    pop.append(sep);

    const custom = document.createElement("button");
    custom.className = "popover-item";
    custom.innerHTML = `${icons.edit()}<span>Custom Model...</span>`;
    custom.onclick = async () => {
      closeAnyPopover();
      const val = window.prompt("Enter model identifier:", provider.model || "");
      if (!val?.trim()) return;
      provider.model = val.trim();
      await api.saveConfig(state.config).catch(() => {});
      notify();
    };
    pop.append(custom);
  };

  renderPopoverContents();
  document.body.append(pop);
  openPopoverEl = pop;
}

function getSlashQuery(ta: HTMLTextAreaElement): string | null {
  const val = ta.value;
  if (!val.startsWith("/")) return null;
  const cursor = ta.selectionStart ?? val.length;
  const beforeCursor = val.slice(0, cursor);
  if (/\s/.test(beforeCursor)) return null;
  return beforeCursor.slice(1);
}

const BUILTIN_PLAN_COMMAND: SlashCommand = {
  name: "plan",
  description: "Draft an editable implementation plan before applying changes",
  inputHint: "<goal>",
};

function getAvailableSlashCommands(): SlashCommand[] {
  const provider = activeProvider();
  const providerCmds = provider ? state.commandsByProvider[provider.id] ?? [] : [];
  const hasPlan = providerCmds.some((c) => c.name.toLowerCase() === "plan");
  if (hasPlan) return providerCmds;
  return [BUILTIN_PLAN_COMMAND, ...providerCmds];
}

function scoreSlashMatch(cmd: SlashCommand, query: string): number {
  const q = query.toLowerCase();
  if (!q) return 0;
  const name = cmd.name.toLowerCase();
  if (name === q) return 0;
  if (name.startsWith(q)) return 1;
  if (name.includes(q)) return 2;
  if (cmd.description.toLowerCase().includes(q)) return 3;
  let qi = 0;
  for (let i = 0; i < name.length && qi < q.length; i++) {
    if (name[i] === q[qi]) qi++;
  }
  return qi === q.length ? 4 : -1;
}

function filterSlashCommands(commands: SlashCommand[], query: string): SlashCommand[] {
  if (!query) return commands;
  return commands
    .map((cmd) => ({ cmd, score: scoreSlashMatch(cmd, query) }))
    .filter((entry) => entry.score >= 0)
    .sort((a, b) => a.score - b.score || a.cmd.name.localeCompare(b.cmd.name))
    .map((entry) => entry.cmd);
}

function updateSlashMenu(
  composer: HTMLElement,
  ta: HTMLTextAreaElement,
  query: string,
  onRequestCommands: () => void,
): void {
  const provider = activeProvider();
  if (
    provider?.kind === "acp" &&
    !(provider.id in state.commandsByProvider) &&
    state.commandsLoadingProviderId !== provider.id
  ) {
    onRequestCommands();
  }
  slashActiveIndex = 0;
  renderSlashMenuContents(composer, ta, query);
}

function renderSlashMenuContents(
  composer: HTMLElement,
  ta: HTMLTextAreaElement,
  query: string,
): void {
  const provider = activeProvider();
  const all = getAvailableSlashCommands();
  slashFiltered = filterSlashCommands(all, query);
  if (slashActiveIndex >= slashFiltered.length) {
    slashActiveIndex = Math.max(0, slashFiltered.length - 1);
  }

  if (!slashMenuEl || slashMenuEl.parentElement !== composer) {
    slashMenuEl?.remove();
    const menu = document.createElement("div");
    menu.className = "slash-menu";
    menu.onclick = (e) => e.stopPropagation();
    composer.append(menu);
    slashMenuEl = menu;
  }

  slashMenuEl.innerHTML = "";

  const isLoading = provider && state.commandsLoadingProviderId === provider.id;

  const list = document.createElement("div");
  list.className = "slash-menu-list";

  if (slashFiltered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "slash-menu-empty";
    empty.textContent = isLoading ? "Loading commands…" : "No matching commands";
    list.append(empty);
  } else {
    slashFiltered.forEach((cmd, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "slash-menu-item" + (idx === slashActiveIndex ? " active" : "");

      const cmdEl = document.createElement("span");
      cmdEl.className = "slash-menu-cmd";
      cmdEl.textContent = `/${cmd.name}`;
      btn.append(cmdEl);

      if (cmd.description) {
        const descEl = document.createElement("span");
        descEl.className = "slash-menu-desc";
        descEl.textContent = cmd.description;
        btn.append(descEl);
      } else if (cmd.inputHint) {
        const hintEl = document.createElement("span");
        hintEl.className = "slash-menu-desc";
        hintEl.textContent = cmd.inputHint;
        btn.append(hintEl);
      }

      btn.onmousedown = (e) => {
        // Keep focus on the textarea so click inserts cleanly without blur flicker.
        e.preventDefault();
      };
      btn.onclick = () => {
        applySlashCommand(ta, cmd);
      };
      list.append(btn);
    });
    if (isLoading) {
      const loadingRow = document.createElement("div");
      loadingRow.className = "slash-menu-empty";
      loadingRow.textContent = "Loading more commands…";
      list.append(loadingRow);
    }
  }

  slashMenuEl.append(list);

  // Scroll active item into view.
  const activeNode = list.children[slashActiveIndex] as HTMLElement | undefined;
  activeNode?.scrollIntoView({ block: "nearest" });
}

function applySlashCommand(ta: HTMLTextAreaElement, cmd: SlashCommand): void {
  const val = ta.value;
  const cursor = ta.selectionStart ?? val.length;
  const afterToken = val.slice(cursor);
  const rest = afterToken.startsWith(" ") ? afterToken : ` ${afterToken}`;
  const next = `/${cmd.name}${rest}`;
  draftText = next;
  ta.value = next;
  const nextPos = cmd.name.length + 2;
  ta.focus();
  ta.setSelectionRange(nextPos, nextPos);
  ta.style.height = "auto";
  ta.style.height = `${Math.min(120, Math.max(36, ta.scrollHeight))}px`;
  closeSlashMenu();
}

// Keep unused ref suppressed cleanly for future refresh hooks.
void slashRequestCommands;

function escapeText(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
