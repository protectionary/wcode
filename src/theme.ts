import type { AppearanceConfig } from "./types";

export interface ThemePalette {
  editorBg: string;
  sidebarBg: string;
  inspectorBg: string;
  barBg: string;
  debugBg: string;
  fgPrimary: string;
  fgSecondary: string;
  fgDim: string;
  syntax: Record<SyntaxTokenKey, string>;
}

export type SyntaxTokenKey =
  | "keyword"
  | "ident"
  | "type"
  | "string"
  | "number"
  | "comment"
  | "operator"
  | "func"
  | "property"
  | "constant"
  | "builtin"
  | "tag"
  | "attr"
  | "macro"
  | "regexp"
  | "invalid";

export const SYNTAX_TOKEN_LABELS: { key: SyntaxTokenKey; label: string }[] = [
  { key: "keyword", label: "Keywords" },
  { key: "ident", label: "Identifiers" },
  { key: "type", label: "Types" },
  { key: "func", label: "Functions" },
  { key: "string", label: "Strings" },
  { key: "number", label: "Numbers" },
  { key: "comment", label: "Comments" },
  { key: "operator", label: "Operators" },
  { key: "property", label: "Properties" },
  { key: "constant", label: "Constants" },
  { key: "builtin", label: "Built-ins" },
  { key: "macro", label: "Macros" },
  { key: "tag", label: "Tags" },
  { key: "attr", label: "Attributes" },
  { key: "regexp", label: "Regex" },
  { key: "invalid", label: "Invalid" },
];

export interface ThemePresetDef {
  id: string;
  darkLabel: string;
  lightLabel: string;
  dark: ThemePalette;
  light: ThemePalette;
}

const DARK_SYNTAX: Record<SyntaxTokenKey, string> = {
  keyword: "#fc5fa3",
  ident: "#e5e5e7",
  type: "#5dd8ff",
  string: "#fc6a5d",
  number: "#d0bf69",
  comment: "#7eb586",
  operator: "#a1a1a6",
  func: "#67b7a4",
  property: "#9cdcfe",
  constant: "#b788f5",
  builtin: "#9ef1dd",
  tag: "#fc5fa3",
  attr: "#d0bf69",
  macro: "#fd8f3f",
  regexp: "#ff9d76",
  invalid: "#ff6961",
};

const LIGHT_SYNTAX: Record<SyntaxTokenKey, string> = {
  keyword: "#9b2393",
  ident: "#1d1d1f",
  type: "#0b4f79",
  string: "#c41a16",
  number: "#1c00cf",
  comment: "#326d3a",
  operator: "#535357",
  func: "#255e66",
  property: "#0f68a0",
  constant: "#6c36a9",
  builtin: "#0b6e66",
  tag: "#9b2393",
  attr: "#7a5700",
  macro: "#9a4200",
  regexp: "#a82a20",
  invalid: "#c40014",
};

export const THEME_PRESETS: ThemePresetDef[] = [
  {
    id: "xcode",
    darkLabel: "Xcode Dark",
    lightLabel: "Xcode Light",
    dark: {
      editorBg: "#1e1e1e",
      sidebarBg: "#252526",
      inspectorBg: "#252526",
      barBg: "#2c2c2e",
      debugBg: "#1b1b1c",
      fgPrimary: "#e5e5e7",
      fgSecondary: "#a1a1a6",
      fgDim: "#86868b",
      syntax: { ...DARK_SYNTAX },
    },
    light: {
      editorBg: "#ffffff",
      sidebarBg: "#f3f3f5",
      inspectorBg: "#f3f3f5",
      barBg: "#ececee",
      debugBg: "#f7f7f9",
      fgPrimary: "#1d1d1f",
      fgSecondary: "#5e5e63",
      fgDim: "#6e6e73",
      syntax: { ...LIGHT_SYNTAX },
    },
  },
  {
    id: "graphite",
    darkLabel: "Graphite",
    lightLabel: "Graphite",
    dark: {
      editorBg: "#222224",
      sidebarBg: "#29292b",
      inspectorBg: "#29292b",
      barBg: "#303033",
      debugBg: "#1d1d1f",
      fgPrimary: "#e8e8ea",
      fgSecondary: "#a3a3a8",
      fgDim: "#86868b",
      syntax: { ...DARK_SYNTAX, keyword: "#d494dc", type: "#8cc2e6", func: "#89c4b3" },
    },
    light: {
      editorBg: "#f7f7f9",
      sidebarBg: "#ededf0",
      inspectorBg: "#ededf0",
      barBg: "#e5e5e8",
      debugBg: "#f1f1f4",
      fgPrimary: "#1d1d1f",
      fgSecondary: "#58585e",
      fgDim: "#68686e",
      syntax: { ...LIGHT_SYNTAX, keyword: "#6b3d85", type: "#1c567d" },
    },
  },
  {
    id: "dusk",
    darkLabel: "Dusk",
    lightLabel: "Dusk",
    dark: {
      editorBg: "#1e2028",
      sidebarBg: "#252831",
      inspectorBg: "#252831",
      barBg: "#2b2f3a",
      debugBg: "#191b22",
      fgPrimary: "#e6e8f0",
      fgSecondary: "#a0a6b8",
      fgDim: "#858ba0",
      syntax: { ...DARK_SYNTAX, keyword: "#d58de8", string: "#e0847d", type: "#7ec8ff", comment: "#7cb88b" },
    },
    light: {
      editorBg: "#f4f5fa",
      sidebarBg: "#e9ecf4",
      inspectorBg: "#e9ecf4",
      barBg: "#e0e4ef",
      debugBg: "#eef0f7",
      fgPrimary: "#1d1f29",
      fgSecondary: "#52586a",
      fgDim: "#62687c",
      syntax: { ...LIGHT_SYNTAX, keyword: "#7a2c9e", string: "#b52822" },
    },
  },
  {
    id: "midnight",
    darkLabel: "Midnight",
    lightLabel: "Midnight",
    dark: {
      editorBg: "#181c22",
      sidebarBg: "#20252c",
      inspectorBg: "#20252c",
      barBg: "#262c35",
      debugBg: "#14181e",
      fgPrimary: "#e4e9f2",
      fgSecondary: "#99a3b5",
      fgDim: "#808b9e",
      syntax: { ...DARK_SYNTAX, keyword: "#e077b8", type: "#6bd8e8", func: "#72b8ff" },
    },
    light: {
      editorBg: "#f0f4f8",
      sidebarBg: "#e5ecf3",
      inspectorBg: "#e5ecf3",
      barBg: "#dbe3ec",
      debugBg: "#ebf0f5",
      fgPrimary: "#182028",
      fgSecondary: "#4e5b6c",
      fgDim: "#5b6878",
      syntax: { ...LIGHT_SYNTAX, type: "#0a577a", func: "#1d4f9c" },
    },
  },
  {
    id: "slate",
    darkLabel: "Slate",
    lightLabel: "Slate",
    dark: {
      editorBg: "#1c2025",
      sidebarBg: "#23282e",
      inspectorBg: "#23282e",
      barBg: "#2a3037",
      debugBg: "#171b20",
      fgPrimary: "#e5e9ed",
      fgSecondary: "#9ca4ae",
      fgDim: "#838b96",
      syntax: { ...DARK_SYNTAX, keyword: "#cf84e8", type: "#73c9d9", string: "#f0896b" },
    },
    light: {
      editorBg: "#f3f5f7",
      sidebarBg: "#e7ebef",
      inspectorBg: "#e7ebef",
      barBg: "#dee3e8",
      debugBg: "#edf0f3",
      fgPrimary: "#1c2127",
      fgSecondary: "#525b66",
      fgDim: "#606a76",
      syntax: { ...LIGHT_SYNTAX, keyword: "#702f94", string: "#a83316" },
    },
  },
  {
    id: "ash",
    darkLabel: "Ash",
    lightLabel: "Ash",
    dark: {
      editorBg: "#232325",
      sidebarBg: "#2b2b2e",
      inspectorBg: "#2b2b2e",
      barBg: "#333336",
      debugBg: "#1d1d1f",
      fgPrimary: "#eae8e4",
      fgSecondary: "#a7a49f",
      fgDim: "#8b8882",
      syntax: { ...DARK_SYNTAX, keyword: "#f28cb1", type: "#8ccfd9", comment: "#90b58a" },
    },
    light: {
      editorBg: "#f5f4f2",
      sidebarBg: "#ebe9e6",
      inspectorBg: "#ebe9e6",
      barBg: "#e2e0dc",
      debugBg: "#efedea",
      fgPrimary: "#242321",
      fgSecondary: "#5d5a56",
      fgDim: "#6c6964",
      syntax: { ...LIGHT_SYNTAX, comment: "#3c6936", macro: "#8f4500" },
    },
  },
];

export function resolvePreset(presetId: string): ThemePresetDef {
  const normalized = presetId === "obsidian" || presetId === "carbon" || presetId === "noir" ? "xcode" : presetId;
  return THEME_PRESETS.find((p) => p.id === normalized) ?? THEME_PRESETS[0];
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return Number.isNaN(r + g + b) ? null : [r, g, b];
  }
  if (clean.length !== 6) return null;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return Number.isNaN(r + g + b) ? null : [r, g, b];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const to = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0");
  return `#${to(r)}${to(g)}${to(b)}`;
}

function mixRgb(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  const k = clamp(t, 0, 1);
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
}

function channelLum(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  return 0.2126 * channelLum(rgb[0]) + 0.7152 * channelLum(rgb[1]) + 0.0722 * channelLum(rgb[2]);
}

export function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

export function ensureMinContrast(fgHex: string, bgHex: string, minRatio = 4.5): string {
  const fgRgb = hexToRgb(fgHex);
  const bgRgb = hexToRgb(bgHex);
  if (!fgRgb || !bgRgb) return fgHex;
  if (contrastRatio(fgHex, bgHex) >= minRatio) return fgHex;

  const bgIsDark = relativeLuminance(bgHex) < 0.5;
  const target: [number, number, number] = bgIsDark ? [255, 255, 255] : [0, 0, 0];
  let lo = 0;
  let hi = 1;
  let best = rgbToHex(target[0], target[1], target[2]);
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2;
    const mixed = mixRgb(fgRgb, target, mid);
    const hex = rgbToHex(mixed[0], mixed[1], mixed[2]);
    if (contrastRatio(hex, bgHex) >= minRatio) {
      best = hex;
      hi = mid;
    } else {
      lo = mid;
    }
  }
  return best;
}

function scaleBackground(baseHex: string, intensity: number, isLight: boolean): string {
  const rgb = hexToRgb(baseHex);
  if (!rgb) return baseHex;
  const t = clamp(intensity, 0, 1);
  if (isLight) {
    const muted: [number, number, number] = [232, 232, 236];
    const crisp: [number, number, number] = [255, 255, 255];
    if (t <= 0.5) return rgbToHex(...mixRgb(muted, rgb, t * 2));
    return rgbToHex(...mixRgb(rgb, crisp, (t - 0.5) * 0.55));
  }
  const lifted: [number, number, number] = [44, 44, 48];
  const deep: [number, number, number] = [14, 14, 16];
  if (t <= 0.5) return rgbToHex(...mixRgb(lifted, rgb, t * 2));
  return rgbToHex(...mixRgb(rgb, deep, (t - 0.5) * 0.72));
}

function scaleForeground(fgHex: string, bgHex: string, intensity: number, isLight: boolean): string {
  const fgRgb = hexToRgb(fgHex);
  const bgRgb = hexToRgb(bgHex);
  if (!fgRgb || !bgRgb) return fgHex;
  const t = clamp(intensity, 0, 1);
  const softBlend = mixRgb(bgRgb, fgRgb, 0.52 + t * 0.48);
  const edgeTarget: [number, number, number] = isLight ? [0, 0, 0] : [255, 255, 255];
  const boosted = t > 0.85 ? mixRgb(softBlend, edgeTarget, (t - 0.85) * 1.2) : softBlend;
  return ensureMinContrast(rgbToHex(...boosted), bgHex, 4.5);
}

export function resolveEffectiveColors(
  appearance: AppearanceConfig,
  scheme: "dark" | "light",
  presetOverride?: string | null,
): {
  editorBg: string;
  sidebarBg: string;
  inspectorBg: string;
  barBg: string;
  debugBg: string;
  editorBgImage: string;
  fgPrimary: string;
  fgSecondary: string;
  fgDim: string;
  syntax: Record<SyntaxTokenKey, string>;
  presetId: string;
} {
  const preset = resolvePreset(presetOverride || appearance.themePreset || "xcode");
  const isLight = scheme === "light";
  const palette = isLight ? preset.light : preset.dark;

  const baseEditor = appearance.bgColorOverride || palette.editorBg;
  const editorBg = scaleBackground(baseEditor, appearance.backgroundIntensity, isLight);
  const editorRgb = hexToRgb(editorBg) ?? [30, 30, 30];

  const shift = isLight ? -10 : 8;
  const barShift = isLight ? -18 : 15;
  const debugShift = isLight ? -5 : -5;

  const sidebarBg = appearance.bgColorOverride
    ? rgbToHex(editorRgb[0] + shift, editorRgb[1] + shift, editorRgb[2] + shift)
    : palette.sidebarBg;
  const inspectorBg = sidebarBg;
  const barBg = appearance.bgColorOverride
    ? rgbToHex(editorRgb[0] + barShift, editorRgb[1] + barShift, editorRgb[2] + barShift)
    : palette.barBg;
  const debugBg = appearance.bgColorOverride
    ? rgbToHex(editorRgb[0] + debugShift, editorRgb[1] + debugShift, editorRgb[2] + debugShift)
    : palette.debugBg;

  const fgBase = appearance.fgColorOverride || palette.fgPrimary;
  const fgPrimary = scaleForeground(fgBase, editorBg, appearance.textIntensity, isLight);
  const fgSecondary = ensureMinContrast(palette.fgSecondary, editorBg, 4.5);
  const fgDim = ensureMinContrast(palette.fgDim, sidebarBg, 3.6);

  const syntax = {} as Record<SyntaxTokenKey, string>;
  for (const { key } of SYNTAX_TOKEN_LABELS) {
    const overridden = appearance.tokenOverrides?.[key];
    if (overridden) {
      syntax[key] = overridden;
    } else if (key === "ident") {
      syntax[key] = fgPrimary;
    } else {
      syntax[key] = scaleForeground(palette.syntax[key], editorBg, appearance.textIntensity, isLight);
    }
  }

  const gradTarget = isLight
    ? rgbToHex(editorRgb[0] - 8, editorRgb[1] - 8, editorRgb[2] - 4)
    : rgbToHex(editorRgb[0] + 10, editorRgb[1] + 12, editorRgb[2] + 18);
  const editorBgImage = appearance.bgGradient
    ? `linear-gradient(180deg, ${editorBg} 0%, ${gradTarget} 100%)`
    : "none";

  return {
    editorBg,
    sidebarBg,
    inspectorBg,
    barBg,
    debugBg,
    editorBgImage,
    fgPrimary,
    fgSecondary,
    fgDim,
    syntax,
    presetId: preset.id,
  };
}
