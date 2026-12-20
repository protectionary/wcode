import { detectProviderBrand, providerBrandIcon } from "../icons";
import { api } from "../ipc";
import { renderMarkdown } from "../markdown";
import { activeProvider, notify, state } from "../state";
import type { SlashCommand, TranscriptItem } from "../types";
import type { DiffCallbacks } from "./diff_card";
import { showAnchoredMenu, type MenuEntry } from "./menu";

export interface AgentCallbacks {
  onSend: (convId: string, prompt: string) => void;
  onStop: (convId: string) => void;
  onSwitchProvider: (convId: string, providerId: string) => void;
  onManageProviders: () => void;
  onRequestCommands: (convId: string) => void;
  onPermission: (convId: string, item: TranscriptItem, optionId: string | null, label: string) => void;
  onSavePlan: (convId: string) => void;
  onImplementPlan: (convId: string, approved: boolean) => void;
  onJumpToConversation: (convId: string, split: boolean) => void;
  diff: DiffCallbacks;
}

let slashMenuEl: HTMLElement | null = null;
let slashFiltered: SlashCommand[] = [];
let slashConvId: string | null = null;
let slashComposerEl: HTMLElement | null = null;
let slashTextareaEl: HTMLTextAreaElement | null = null;

export function closeSlashMenu(): void {
  slashMenuEl?.remove();
  slashMenuEl = null;
  slashFiltered = [];
  slashConvId = null;
  slashComposerEl = null;
  slashTextareaEl = null;
}

export function closeAnyPopover(): void {
  closeSlashMenu();
}

export function refreshSlashMenu(): void {
  if (!slashMenuEl || !slashTextareaEl || !slashComposerEl || !slashConvId) return;
  closeSlashMenu();
}

export function patchStreamingAssistantItem(convId: string, item: TranscriptItem): boolean {
  const transcript = document.getElementById(`agent-transcript-${convId}`);
  if (!transcript) return false;
  const node = transcript.querySelector<HTMLElement>(`[data-item-id="${CSS.escape(item.id)}"]`);
  if (!node) return false;
  let th = node.querySelector<HTMLElement>(".sb-msg-thought");
  if (item.thought) {
    if (!th) {
      th = document.createElement("div");
      th.className = "sb-msg-thought";
      node.prepend(th);
    }
    th.textContent = item.thought;
  }
  const md = node.querySelector<HTMLElement>(".md-stream") ?? node.querySelector<HTMLElement>(".md");
  if (md) md.innerHTML = renderMarkdown(item.text || "");
  transcript.scrollTop = transcript.scrollHeight;
  return true;
}

const MODEL_PRESETS: Record<string, string[]> = {
  claude: ["claude-sonnet-4-20250514", "claude-opus-4-20250514", "claude-3-7-sonnet-latest"],
  grok: ["grok-3", "grok-3-mini"],
  gemini: ["gemini-2.5-pro", "gemini-2.5-flash"],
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
  ],
};

export const EFFORT_LEVELS = ["Low", "Medium", "High", "XHigh"] as const;
export type EffortLevel = (typeof EFFORT_LEVELS)[number];

export function formatModelButtonLabel(modelId: string): string {
  const cleaned = modelId
    .replace(/\s*\((XHigh|High|Medium|Low)\)\s*$/i, "")
    .replace(/-\d{8}$/, "")
    .replace(/-latest$/, "");
  return cleaned.replace(/^Gemini\s+/i, "");
}

export function getEffortLevel(provider: ReturnType<typeof activeProvider>): EffortLevel {
  if (!provider) return "Medium";
  const match = provider.model.match(/\((XHigh|High|Medium|Low)\)\s*$/i);
  if (match) {
    const raw = match[1].toLowerCase();
    if (raw === "xhigh") return "XHigh";
    if (raw === "high") return "High";
    if (raw === "low") return "Low";
    return "Medium";
  }
  const saved = localStorage.getItem(`wcode.effort.${provider.id}`);
  if (saved && (EFFORT_LEVELS as readonly string[]).includes(saved)) {
    return saved as EffortLevel;
  }
  return "Medium";
}

export function openEffortPopover(
  anchor: HTMLElement,
  provider: ReturnType<typeof activeProvider>,
  above = true,
): void {
  if (!provider) return;
  const current = getEffortLevel(provider);
  const entries: MenuEntry[] = EFFORT_LEVELS.map((lvl) => ({
    label: lvl,
    checked: current === lvl,
    onClick: async () => {
      localStorage.setItem(`wcode.effort.${provider.id}`, lvl);
      if (/\((XHigh|High|Medium|Low)\)\s*$/i.test(provider.model)) {
        provider.model = provider.model.replace(/\((XHigh|High|Medium|Low)\)\s*$/i, `(${lvl})`);
        await api.saveConfig(state.config).catch(() => {});
      }
      notify();
    },
  }));
  showAnchoredMenu(anchor, entries, { title: "Effort", above, minWidth: 140 });
}

export function openModelPopover(
  anchor: HTMLElement,
  provider: ReturnType<typeof activeProvider>,
  above = true,
): void {
  if (!provider) return;
  let brand = detectProviderBrand(`${provider.name} ${provider.baseUrl} ${provider.command}`);
  if (brand === "generic") brand = detectProviderBrand(provider.model);
  const presets = MODEL_PRESETS[brand] ?? ["gpt-4.1", "gemini-2.5-pro", "claude-sonnet-4-20250514"];
  const currentBase = provider.model.replace(/\s*\((XHigh|High|Medium|Low)\)\s*$/i, "").trim().toLowerCase();
  const currentEffort = getEffortLevel(provider);

  const seen = new Set<string>();
  const uniqueModels: { label: string; hasEffort: boolean }[] = [];
  for (const m of presets) {
    const hasEffort = /\s*\((XHigh|High|Medium|Low)\)\s*$/i.test(m);
    const base = m.replace(/\s*\((XHigh|High|Medium|Low)\)\s*$/i, "").trim();
    const key = base.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    uniqueModels.push({ label: base, hasEffort });
  }

  const entries: MenuEntry[] = uniqueModels.map((item) => ({
    label: item.label,
    icon: providerBrandIcon(item.label, 13),
    checked: currentBase === item.label.toLowerCase(),
    onClick: async () => {
      provider.model = item.hasEffort ? `${item.label} (${currentEffort})` : item.label;
      await api.saveConfig(state.config).catch(() => {});
      notify();
    },
  }));
  entries.push(
    { separator: true },
    {
      label: "Custom Model…",
      onClick: async () => {
        const val = window.prompt("Enter model identifier:", provider.model || "");
        if (!val?.trim()) return;
        provider.model = val.trim();
        await api.saveConfig(state.config).catch(() => {});
        notify();
      },
    },
  );
  showAnchoredMenu(anchor, entries, { title: "Models", above, minWidth: 200 });
}

void slashFiltered;
