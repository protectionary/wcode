import { detectProviderBrand, icons, providerBrandIcon } from "../icons";
import { api } from "../ipc";
import {
  applyAppearanceVars,
  DEFAULT_TOOLBAR_ORDER,
  getColorScheme,
  notify,
  setColorSchemePref,
  state,
} from "../state";
import { resolveEffectiveColors, SYNTAX_TOKEN_LABELS, THEME_PRESETS } from "../theme";
import type { ColorSchemePref, ProviderKind, ProviderProfile } from "../types";
import { TOOLBAR_CATALOG } from "./toolbar";

const MONO_PRESETS = [
  { label: "SF Mono", value: '"SF Mono", "Cascadia Code", "JetBrains Mono", Consolas, monospace' },
  { label: "JetBrains Mono", value: '"JetBrains Mono", "SF Mono", Consolas, monospace' },
  { label: "Cascadia Code", value: '"Cascadia Code", "SF Mono", Consolas, monospace' },
];

const PROSE_PRESETS = [
  { label: "SF Pro", value: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable Text", sans-serif' },
  { label: "Segoe UI", value: '"Segoe UI Variable Text", "Segoe UI", sans-serif' },
  { label: "Inter", value: '"Inter", -apple-system, "Segoe UI", sans-serif' },
];

type SettingsSection = "general" | "intelligence" | "themes" | "editing" | "shortcuts";

interface SettingsHistoryEntry {
  section: SettingsSection;
  providerId?: string;
}

const SETTINGS_NAV: { id: SettingsSection; label: string; icon: () => string }[] = [
  { id: "general", label: "General", icon: icons.settings },
  { id: "intelligence", label: "Intelligence", icon: icons.sparkles },
  { id: "themes", label: "Themes", icon: icons.sun },
  { id: "editing", label: "Editing", icon: icons.edit },
  { id: "shortcuts", label: "Shortcuts", icon: icons.terminal },
];

export function openAppearanceModal(
  onEditorPrefsChanged: () => void,
  onFontChanged?: () => void,
): void {
  openSettingsWindow("themes", onEditorPrefsChanged, onFontChanged);
}

export function openProvidersModal(): void {
  openSettingsWindow("intelligence");
}

export function openSettingsWindow(
  initialSection: SettingsSection = "intelligence",
  onEditorPrefsChanged?: () => void,
  onFontChanged?: () => void,
): void {
  const existing = document.querySelector(".settings-backdrop");
  if (existing) existing.remove();

  const profiles: ProviderProfile[] = structuredClone(state.config.providers);
  let showTokenEditor = false;
  let externalToolsEnabled = localStorage.getItem("wcode.externalTools") !== "0";

  const history: SettingsHistoryEntry[] = [{ section: initialSection }];
  let histIndex = 0;

  const currentEntry = () => history[histIndex];
  const navigate = (entry: SettingsHistoryEntry) => {
    const cur = currentEntry();
    if (cur.section === entry.section && cur.providerId === entry.providerId) return;
    history.splice(histIndex + 1);
    history.push(entry);
    histIndex = history.length - 1;
    render();
  };

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop settings-backdrop";
  backdrop.onclick = (e) => {
    if (e.target === backdrop) void closeAndSave();
  };

  const win = document.createElement("div");
  win.className = "settings-window";
  backdrop.append(win);

  const closeAndSave = async () => {
    state.config.providers = profiles;
    if (!profiles.some((p) => p.id === state.config.activeProviderId)) {
      state.config.activeProviderId = profiles[0]?.id ?? "";
    }
    await api.saveConfig(state.config).catch(() => {});
    await api.agentSwitchProvider().catch(() => {});
    notify();
    backdrop.remove();
  };

  const render = () => {
    win.innerHTML = "";
    const cur = currentEntry();

    // Left floating glass sidebar
    const side = document.createElement("div");
    side.className = "settings-sidebar";

    const dots = document.createElement("div");
    dots.className = "settings-dots";
    const closeDot = document.createElement("button");
    closeDot.type = "button";
    closeDot.className = "win-dot close";
    closeDot.title = "Close Settings";
    closeDot.innerHTML = icons.closeTiny;
    closeDot.onclick = () => void closeAndSave();
    const minDot = document.createElement("span");
    minDot.className = "win-dot settings-dot-muted";
    const maxDot = document.createElement("span");
    maxDot.className = "win-dot settings-dot-muted";
    dots.append(closeDot, minDot, maxDot);
    side.append(dots);

    const nav = document.createElement("nav");
    nav.className = "settings-nav";
    for (const item of SETTINGS_NAV) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "settings-nav-item" + (cur.section === item.id ? " active" : "");
      btn.innerHTML = `<span class="settings-nav-icon">${item.icon()}</span><span>${item.label}</span>`;
      btn.onclick = () => navigate({ section: item.id });
      nav.append(btn);
    }
    side.append(nav);

    // Right content area
    const main = document.createElement("div");
    main.className = "settings-main";

    const head = document.createElement("div");
    head.className = "settings-head";

    const histPill = document.createElement("div");
    histPill.className = "settings-hist-pill";
    const backBtn = document.createElement("button");
    backBtn.type = "button";
    backBtn.className = "settings-hist-btn";
    backBtn.title = "Back";
    backBtn.disabled = histIndex <= 0;
    backBtn.innerHTML = icons.chevLeft();
    backBtn.onclick = () => {
      if (histIndex > 0) {
        histIndex--;
        render();
      }
    };
    const fwdBtn = document.createElement("button");
    fwdBtn.type = "button";
    fwdBtn.className = "settings-hist-btn";
    fwdBtn.title = "Forward";
    fwdBtn.disabled = histIndex >= history.length - 1;
    fwdBtn.innerHTML = icons.chevRight();
    fwdBtn.onclick = () => {
      if (histIndex < history.length - 1) {
        histIndex++;
        render();
      }
    };
    histPill.append(backBtn, fwdBtn);

    const titleEl = document.createElement("h2");
    titleEl.className = "settings-title";
    const activeProviderDetail =
      cur.section === "intelligence" && cur.providerId
        ? profiles.find((p) => p.id === cur.providerId)
        : undefined;
    titleEl.textContent = activeProviderDetail
      ? activeProviderDetail.name
      : SETTINGS_NAV.find((n) => n.id === cur.section)?.label ?? "Settings";

    const doneBtn = document.createElement("button");
    doneBtn.type = "button";
    doneBtn.className = "btn-pill-sm";
    doneBtn.style.marginLeft = "auto";
    doneBtn.textContent = "Done";
    doneBtn.onclick = () => void closeAndSave();

    head.append(histPill, titleEl, doneBtn);
    main.append(head);

    const scroll = document.createElement("div");
    scroll.className = "settings-scroll";

    if (cur.section === "intelligence") {
      if (activeProviderDetail) {
        renderProviderDetailPane(scroll, activeProviderDetail);
      } else {
        renderIntelligencePane(scroll);
      }
    } else if (cur.section === "themes") {
      renderThemesPane(scroll);
    } else if (cur.section === "editing") {
      renderEditingPane(scroll);
    } else if (cur.section === "general") {
      renderGeneralPane(scroll);
    } else if (cur.section === "shortcuts") {
      renderShortcutsPane(scroll);
    }

    main.append(scroll);
    win.append(side, main);
  };

  const renderIntelligencePane = (scroll: HTMLElement) => {
    // Hero card matching Xcode 27 Coding Intelligence card
    const hero = document.createElement("div");
    hero.className = "settings-card settings-hero-card";
    hero.innerHTML = `<div class="settings-hero-badge">${icons.sparkles()}</div>
      <div class="settings-hero-text">
        <div class="settings-hero-title">Coding Intelligence</div>
        <div class="settings-hero-desc">Supercharge your wcode experience with connected coding agents and your choice of model. Third-party models will have access to your project files and code.</div>
      </div>`;
    scroll.append(hero);

    // Providers grouped list
    const provLabel = document.createElement("div");
    provLabel.className = "settings-section-label";
    provLabel.textContent = "Providers";
    scroll.append(provLabel);

    const provCard = document.createElement("div");
    provCard.className = "settings-card settings-list-card";

    for (const p of profiles) {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "settings-provider-row";
      const brand = detectProviderBrand(`${p.name} ${p.model} ${p.baseUrl} ${p.command}`);
      const sub =
        p.kind === "acp"
          ? `ACP Agent · ${p.command || "stdio"}`
          : p.model
            ? `${p.model}`
            : p.kind === "gemini"
              ? "Gemini REST API"
              : "OpenAI-Compatible API";
      row.innerHTML = `<span class="settings-provider-icon brand-bg-${brand}">${providerBrandIcon(`${p.name} ${p.model} ${p.baseUrl} ${p.command}`, 18)}</span>
        <span class="settings-provider-meta">
          <span class="settings-provider-name">${escapeHtmlLocal(p.name)}${p.id === state.config.activeProviderId ? ' <span class="settings-active-pill">Active</span>' : ""}</span>
          <span class="settings-provider-sub">${escapeHtmlLocal(sub)}</span>
        </span>
        <span class="settings-row-chev">${icons.chevRight()}</span>`;
      row.onclick = () => navigate({ section: "intelligence", providerId: p.id });
      provCard.append(row);
    }
    scroll.append(provCard);

    // Right-aligned "Add a Provider…" button
    const addRow = document.createElement("div");
    addRow.className = "settings-action-row";
    const addBtn = document.createElement("button");
    addBtn.type = "button";
    addBtn.className = "settings-pill-btn";
    addBtn.textContent = "Add a Provider…";
    addBtn.onclick = () => {
      const id = `custom-${Date.now()}`;
      profiles.push({
        id,
        name: "Custom Provider",
        kind: "openai",
        command: "",
        args: [],
        env: {},
        baseUrl: "http://localhost:11434/v1",
        model: "",
        apiKey: "",
        apiKeyEnv: "",
      });
      navigate({ section: "intelligence", providerId: id });
    };
    addRow.append(addBtn);
    scroll.append(addRow);

    // Bottom toggle card matching "Xcode Tools"
    const toolsCard = document.createElement("div");
    toolsCard.className = "settings-card settings-toggle-card";
    const top = toggleRow("External Agent Tools", externalToolsEnabled, (v) => {
      externalToolsEnabled = v;
      localStorage.setItem("wcode.externalTools", v ? "1" : "0");
    });
    const note = document.createElement("div");
    note.className = "settings-card-note";
    note.textContent =
      "Allows external coding agents and ACP providers to connect to wcode workspaces, read open buffers, and propose inline diffs.";
    toolsCard.append(top, note);
    scroll.append(toolsCard);
  };

  const renderProviderDetailPane = (scroll: HTMLElement, current: ProviderProfile) => {
    const card = document.createElement("div");
    card.className = "settings-card settings-form-card";

    card.append(textRow("Display Name", current.name, (v) => { current.name = v; }));

    const kindRow = document.createElement("div");
    kindRow.className = "form-row";
    kindRow.innerHTML = `<label>Protocol</label>`;
    const kField = document.createElement("div");
    kField.className = "field";
    const sel = document.createElement("select");
    sel.className = "input-box";
    for (const k of [
      { v: "acp", l: "ACP v1 (stdio JSON-RPC)" },
      { v: "openai", l: "OpenAI-Compatible (HTTP/SSE)" },
      { v: "gemini", l: "Gemini REST (HTTP/SSE)" },
    ] as const) {
      const opt = document.createElement("option");
      opt.value = k.v;
      opt.textContent = k.l;
      if (current.kind === k.v) opt.selected = true;
      sel.append(opt);
    }
    sel.onchange = () => {
      current.kind = sel.value as ProviderKind;
      render();
    };
    kField.append(sel);
    kindRow.append(kField);
    card.append(kindRow);

    if (current.kind === "acp") {
      card.append(
        textRow("Command", current.command, (v) => { current.command = v; }, "agy"),
        textRow("Args", current.args.join(" "), (v) => {
          current.args = v.trim() ? v.trim().split(/\s+/) : [];
        }, "acp"),
        textRow("Environment", formatEnv(current.env), (v) => {
          current.env = parseEnv(v);
        }, "KEY=VALUE"),
      );
    } else {
      card.append(
        textRow("Base URL", current.baseUrl, (v) => { current.baseUrl = v; }),
        textRow("Model", current.model, (v) => { current.model = v; }),
        textRow("API Key", current.apiKey, (v) => { current.apiKey = v; }, "Optional", "password"),
        textRow("API Key Env Var", current.apiKeyEnv, (v) => { current.apiKeyEnv = v; }),
      );
    }

    scroll.append(card);

    const actions = document.createElement("div");
    actions.className = "settings-action-row";
    actions.style.justifyContent = "space-between";

    if (profiles.length > 1) {
      const del = document.createElement("button");
      del.type = "button";
      del.className = "btn-pill-sm danger";
      del.textContent = "Delete Provider";
      del.onclick = () => {
        const idx = profiles.findIndex((p) => p.id === current.id);
        if (idx >= 0) profiles.splice(idx, 1);
        navigate({ section: "intelligence" });
      };
      actions.append(del);
    } else {
      actions.append(document.createElement("span"));
    }

    const setActive = document.createElement("button");
    setActive.type = "button";
    const isAct = state.config.activeProviderId === current.id;
    setActive.className = "btn-pill-sm" + (isAct ? "" : " primary");
    setActive.textContent = isAct ? "Active Provider" : "Set as Active";
    setActive.disabled = isAct;
    setActive.onclick = () => {
      state.config.activeProviderId = current.id;
      render();
    };
    actions.append(setActive);
    scroll.append(actions);
  };

  const renderThemesPane = (scroll: HTMLElement) => {
    const scheme = getColorScheme();
    const isLight = scheme === "light";
    const effective = resolveEffectiveColors(state.config.appearance, scheme, state.config.appearance.themePreset);

    const preview = document.createElement("pre");
    preview.className = "preview-code";
    preview.innerHTML = `<span style="color:var(--syn-comment)">// wcode workspace configuration</span>\n<span style="color:var(--syn-keyword)">final class</span> <span style="color:var(--syn-type)">Workspace</span> {\n    <span style="color:var(--syn-keyword)">let</span> <span style="color:var(--syn-ident)">name</span> = <span style="color:var(--syn-string)">"wcode"</span>\n}`;
    scroll.append(preview);

    const topCard = document.createElement("div");
    topCard.className = "settings-card settings-form-card";
    const modeRow = document.createElement("div");
    modeRow.className = "form-row";
    modeRow.innerHTML = `<label>Appearance Mode</label>`;
    const mField = document.createElement("div");
    mField.className = "field";
    const modeGroup = document.createElement("div");
    modeGroup.className = "choice-group";
    for (const m of [
      { id: "system" as ColorSchemePref, label: "System" },
      { id: "light" as ColorSchemePref, label: "Light" },
      { id: "dark" as ColorSchemePref, label: "Dark" },
    ]) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "choice-btn" + (state.config.appearance.colorScheme === m.id ? " active" : "");
      b.textContent = m.label;
      b.onclick = () => {
        setColorSchemePref(m.id);
        render();
      };
      modeGroup.append(b);
    }
    mField.append(modeGroup);
    modeRow.append(mField);
    topCard.append(modeRow);
    scroll.append(topCard);

    const grid = document.createElement("div");
    grid.className = "preset-grid";
    for (const preset of THEME_PRESETS) {
      const card = document.createElement("button");
      card.type = "button";
      const isMatch =
        state.config.appearance.themePreset === preset.id ||
        (preset.id === "xcode" && state.config.appearance.themePreset === "obsidian");
      const pal = isLight ? preset.light : preset.dark;
      card.className = "preset-card" + (isMatch ? " active" : "");
      card.innerHTML = `<div class="preset-swatch" style="background:${pal.editorBg};border:1px solid ${isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)"}">
        <div class="preset-bar" style="width:55%;background:${pal.syntax.keyword}"></div>
        <div class="preset-bar" style="width:82%;background:${pal.syntax.type}"></div>
        <div class="preset-bar" style="width:44%;background:${pal.syntax.string}"></div>
      </div><span>${isLight ? preset.lightLabel : preset.darkLabel}</span>`;
      card.onclick = () => {
        state.config.appearance.themePreset = preset.id;
        applyAppearanceVars();
        render();
      };
      grid.append(card);
    }
    scroll.append(grid);

    const tuneCard = document.createElement("div");
    tuneCard.className = "settings-card settings-form-card";
    tuneCard.append(
      sliderRow(
        "Foreground Intensity",
        state.config.appearance.textIntensity,
        0, 1, 0.02,
        (v) => { state.config.appearance.textIntensity = v; applyAppearanceVars(); },
        (v) => `${Math.round(v * 100)}%`,
      ),
      sliderRow(
        "Background Intensity",
        state.config.appearance.backgroundIntensity,
        0, 1, 0.02,
        (v) => { state.config.appearance.backgroundIntensity = v; applyAppearanceVars(); },
        (v) => `${Math.round(v * 100)}%`,
      ),
      colorRow(
        "Foreground Color",
        state.config.appearance.fgColorOverride || effective.fgPrimary,
        Boolean(state.config.appearance.fgColorOverride),
        (hex) => { state.config.appearance.fgColorOverride = hex; applyAppearanceVars(); },
        () => { state.config.appearance.fgColorOverride = null; applyAppearanceVars(); render(); },
      ),
      colorRow(
        "Background Color",
        state.config.appearance.bgColorOverride || effective.editorBg,
        Boolean(state.config.appearance.bgColorOverride),
        (hex) => { state.config.appearance.bgColorOverride = hex; applyAppearanceVars(); },
        () => { state.config.appearance.bgColorOverride = null; applyAppearanceVars(); render(); },
      ),
      toggleRow("Background Gradient", state.config.appearance.bgGradient, (v) => {
        state.config.appearance.bgGradient = v;
        applyAppearanceVars();
      }),
    );

    const tokHeader = document.createElement("div");
    tokHeader.className = "form-row";
    tokHeader.innerHTML = `<label>Syntax Tokens</label>`;
    const tokField = document.createElement("div");
    tokField.className = "field";
    const tokToggle = document.createElement("button");
    tokToggle.type = "button";
    tokToggle.className = "btn-pill-sm";
    tokToggle.textContent = showTokenEditor ? "Hide Colors" : "Customize All Colors";
    tokToggle.onclick = () => { showTokenEditor = !showTokenEditor; render(); };
    const resetAll = document.createElement("button");
    resetAll.type = "button";
    resetAll.className = "btn-pill-sm";
    resetAll.textContent = "Reset";
    resetAll.onclick = () => {
      state.config.appearance.tokenOverrides = {};
      state.config.appearance.fgColorOverride = null;
      state.config.appearance.bgColorOverride = null;
      applyAppearanceVars();
      render();
    };
    tokField.append(tokToggle, resetAll);
    tokHeader.append(tokField);
    tuneCard.append(tokHeader);
    scroll.append(tuneCard);

    if (showTokenEditor) {
      const tokGrid = document.createElement("div");
      tokGrid.className = "token-override-grid";
      for (const { key, label } of SYNTAX_TOKEN_LABELS) {
        const row = document.createElement("div");
        row.className = "token-row";
        const name = document.createElement("span");
        name.className = "tok-name";
        name.textContent = label;
        const locked = Boolean(state.config.appearance.tokenOverrides[key]);
        const well = document.createElement("input");
        well.type = "color";
        well.className = "color-well";
        well.value = normalizeHex(state.config.appearance.tokenOverrides[key] || effective.syntax[key]);
        well.oninput = () => {
          state.config.appearance.tokenOverrides[key] = well.value;
          applyAppearanceVars();
        };
        const lockBtn = document.createElement("button");
        lockBtn.type = "button";
        lockBtn.className = "btn-pill-sm";
        lockBtn.style.height = "20px";
        lockBtn.style.padding = "0 6px";
        lockBtn.style.fontSize = "10px";
        lockBtn.textContent = locked ? "Reset" : "Auto";
        lockBtn.onclick = () => {
          if (locked) delete state.config.appearance.tokenOverrides[key];
          else state.config.appearance.tokenOverrides[key] = well.value;
          applyAppearanceVars();
          render();
        };
        row.append(name, well, lockBtn);
        tokGrid.append(row);
      }
      scroll.append(tokGrid);
    }
  };

  const renderEditingPane = (scroll: HTMLElement) => {
    const behaviorCard = document.createElement("div");
    behaviorCard.className = "settings-card settings-form-card";
    behaviorCard.append(
      toggleRow("Quiet Inline Diagnostics", state.config.appearance.quietDiagnostics, (v) => {
        state.config.appearance.quietDiagnostics = v;
        onEditorPrefsChanged?.();
      }),
      toggleRow("Line Wrapping", state.config.appearance.lineWrapping, (v) => {
        state.config.appearance.lineWrapping = v;
        onEditorPrefsChanged?.();
      }),
      toggleRow("Font Ligatures", state.config.appearance.ligatures, (v) => {
        state.config.appearance.ligatures = v;
        applyAppearanceVars();
        onFontChanged?.();
      }),
    );
    scroll.append(behaviorCard);

    scroll.append(sectionHeading("Code Font"));
    const codeCard = document.createElement("div");
    codeCard.className = "settings-card settings-form-card";
    const codeFam = textRow("Font Family", state.config.appearance.fontFamily, (v) => {
      state.config.appearance.fontFamily = v;
      applyAppearanceVars();
      onFontChanged?.();
    });
    codeCard.append(
      codeFam,
      presetChipsRow(MONO_PRESETS, state.config.appearance.fontFamily, (val) => {
        state.config.appearance.fontFamily = val;
        applyAppearanceVars();
        onFontChanged?.();
        render();
      }),
      sliderRow(
        "Code Size", state.config.appearance.fontSize, 10, 22, 1,
        (v) => { state.config.appearance.fontSize = Math.round(v); applyAppearanceVars(); onFontChanged?.(); },
        (v) => `${Math.round(v)}px`,
      ),
      sliderRow(
        "Line Height", state.config.appearance.lineHeight, 1.2, 2.0, 0.05,
        (v) => { state.config.appearance.lineHeight = Number(v.toFixed(2)); applyAppearanceVars(); onFontChanged?.(); },
        (v) => v.toFixed(2),
      ),
    );
    scroll.append(codeCard);

    scroll.append(sectionHeading("Prose & Console Fonts"));
    const otherCard = document.createElement("div");
    otherCard.className = "settings-card settings-form-card";
    otherCard.append(
      textRow("Prose Family", state.config.appearance.proseFontFamily, (v) => {
        state.config.appearance.proseFontFamily = v;
        applyAppearanceVars();
      }),
      presetChipsRow(PROSE_PRESETS, state.config.appearance.proseFontFamily, (val) => {
        state.config.appearance.proseFontFamily = val;
        applyAppearanceVars();
        render();
      }),
      sliderRow(
        "Prose Size", state.config.appearance.proseFontSize, 11, 20, 1,
        (v) => { state.config.appearance.proseFontSize = Math.round(v); applyAppearanceVars(); },
        (v) => `${Math.round(v)}px`,
      ),
      sliderRow(
        "Console Size", state.config.appearance.consoleFontSize, 10, 18, 1,
        (v) => { state.config.appearance.consoleFontSize = Math.round(v); applyAppearanceVars(); },
        (v) => `${Math.round(v)}px`,
      ),
    );
    scroll.append(otherCard);
  };

  const renderGeneralPane = (scroll: HTMLElement) => {
    const card = document.createElement("div");
    card.className = "settings-card settings-form-card";
    card.append(
      textRow("Run / Build Command", state.config.runCommand, (v) => {
        state.config.runCommand = v;
      }),
      toggleRow("Open Debug Area on Run", state.config.appearance.autoOpenDebug, (v) => {
        state.config.appearance.autoOpenDebug = v;
      }),
    );

    const glassRow = document.createElement("div");
    glassRow.className = "form-row";
    glassRow.innerHTML = `<label>Window Glass</label>`;
    const gField = document.createElement("div");
    gField.className = "field";
    const glassGroup = document.createElement("div");
    glassGroup.className = "choice-group";
    for (const mode of ["acrylic", "mica"] as const) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "choice-btn" + (state.config.appearance.glassMode === mode ? " active" : "");
      b.textContent = mode === "acrylic" ? "Acrylic" : "Mica";
      b.onclick = async () => {
        state.config.appearance.glassMode = mode;
        await api.setGlassMode(mode).catch(() => {});
        render();
      };
      glassGroup.append(b);
    }
    gField.append(glassGroup);
    glassRow.append(gField);
    card.append(glassRow);
    scroll.append(card);

    const tbCard = document.createElement("div");
    tbCard.className = "settings-card settings-form-card";
    const tbRow = document.createElement("div");
    tbRow.className = "form-row";
    tbRow.innerHTML = `<label>Toolbar Layout</label>`;
    const tbBtn = document.createElement("button");
    tbBtn.type = "button";
    tbBtn.className = "btn-pill-sm";
    tbBtn.textContent = "Customize Toolbar…";
    tbBtn.onclick = () => openCustomizeToolbarModal();
    const tbField = document.createElement("div");
    tbField.className = "field";
    tbField.append(tbBtn);
    tbRow.append(tbField);
    tbCard.append(tbRow);
    scroll.append(tbCard);
  };

  const renderShortcutsPane = (scroll: HTMLElement) => {
    const rows = [
      ["Open Folder", "Ctrl+O"],
      ["Toggle Left Sidebar", "Ctrl+0"],
      ["Toggle Right Inspector", "Ctrl+Alt+0"],
      ["Toggle Debug Area", "Ctrl+Shift+Y"],
      ["Settings", "Ctrl+,"],
      ["Project Navigator", "Ctrl+1"],
      ["Source Control Navigator", "Ctrl+2"],
      ["Find Navigator", "Ctrl+4"],
      ["Issues Navigator", "Ctrl+5"],
    ];
    const card = document.createElement("div");
    card.className = "settings-card settings-list-card";
    for (const [label, keys] of rows) {
      const r = document.createElement("div");
      r.className = "settings-shortcut-row";
      r.innerHTML = `<span>${label}</span><kbd>${keys}</kbd>`;
      card.append(r);
    }
    scroll.append(card);
  };

  render();
  document.body.append(backdrop);
}

function escapeHtmlLocal(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function openCustomizeToolbarModal(): void {
  const backdrop = makeBackdrop();
  const modal = document.createElement("div");
  modal.className = "modal";
  backdrop.append(modal);

  const render = () => {
    modal.innerHTML = "";
    const head = document.createElement("div");
    head.className = "modal-head";
    head.innerHTML = `<h2>Customize Toolbar</h2>`;
    const closeX = document.createElement("button");
    closeX.type = "button";
    closeX.className = "mini-icon-btn";
    closeX.innerHTML = icons.close();
    closeX.onclick = () => backdrop.remove();
    head.append(closeX);
    modal.append(head);

    const body = document.createElement("div");
    body.className = "modal-body";

    const hint = document.createElement("p");
    hint.style.color = "var(--fg-secondary)";
    hint.style.fontSize = "12px";
    hint.textContent = "Toggle toolbar items and drag chips below to change order.";
    body.append(hint);

    const grid = document.createElement("div");
    grid.className = "tb-grid";
    for (const def of TOOLBAR_CATALOG) {
      const enabled = state.config.toolbarItems.includes(def.id);
      const card = document.createElement("button");
      card.type = "button";
      card.className = "tb-item-card" + (enabled ? " active" : "");
      card.innerHTML = `${def.icon()}<span>${def.label}</span>`;
      card.onclick = () => {
        if (enabled) {
          state.config.toolbarItems = state.config.toolbarItems.filter((x) => x !== def.id);
        } else {
          state.config.toolbarItems = [...state.config.toolbarItems, def.id];
        }
        notify();
        render();
      };
      grid.append(card);
    }
    body.append(grid);

    const orderLbl = document.createElement("div");
    orderLbl.className = "inspector-label";
    orderLbl.textContent = "Active Order";
    body.append(orderLbl);

    const order = document.createElement("div");
    order.className = "tb-item-order";
    let dragFromIdx: number | null = null;
    state.config.toolbarItems.forEach((id, idx) => {
      const def = TOOLBAR_CATALOG.find((x) => x.id === id);
      const chip = document.createElement("div");
      chip.className = "tb-chip";
      chip.draggable = true;

      const lbl = document.createElement("span");
      lbl.textContent = def?.label ?? id;

      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "tb-chip-remove";
      removeBtn.setAttribute("aria-label", `Remove ${def?.label ?? id}`);
      removeBtn.textContent = "×";
      removeBtn.onclick = (e) => {
        e.stopPropagation();
        state.config.toolbarItems = state.config.toolbarItems.filter((x) => x !== id);
        notify();
        render();
      };

      chip.ondragstart = (e) => {
        dragFromIdx = idx;
        chip.classList.add("dragging");
        e.dataTransfer?.setData("text/plain", String(idx));
      };
      chip.ondragover = (e) => {
        e.preventDefault();
        if (dragFromIdx === null || dragFromIdx === idx) return;
        chip.classList.add("drag-over");
      };
      chip.ondragleave = () => chip.classList.remove("drag-over");
      chip.ondrop = (e) => {
        e.preventDefault();
        chip.classList.remove("drag-over");
        if (dragFromIdx === null || dragFromIdx === idx) return;
        const arr = [...state.config.toolbarItems];
        const [moved] = arr.splice(dragFromIdx, 1);
        arr.splice(idx, 0, moved);
        state.config.toolbarItems = arr;
        dragFromIdx = null;
        notify();
        render();
      };
      chip.ondragend = () => {
        dragFromIdx = null;
        chip.classList.remove("dragging");
        order.querySelectorAll(".drag-over").forEach((el) => el.classList.remove("drag-over"));
      };

      chip.append(lbl, removeBtn);
      order.append(chip);
    });
    body.append(order);
    modal.append(body);

    const foot = document.createElement("div");
    foot.className = "modal-foot";
    const reset = document.createElement("button");
    reset.type = "button";
    reset.className = "btn-pill-sm";
    reset.textContent = "Reset Default";
    reset.onclick = () => {
      state.config.toolbarItems = [...DEFAULT_TOOLBAR_ORDER];
      notify();
      render();
    };
    const done = document.createElement("button");
    done.type = "button";
    done.className = "btn-pill-sm primary";
    done.textContent = "Done";
    done.onclick = async () => {
      await api.saveConfig(state.config).catch(() => {});
      backdrop.remove();
    };
    foot.append(reset, done);
    modal.append(foot);
  };

  render();
  document.body.append(backdrop);
}

function makeBackdrop(): HTMLElement {
  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";
  backdrop.onclick = (e) => {
    if (e.target === backdrop) backdrop.remove();
  };
  return backdrop;
}

function sectionHeading(text: string): HTMLElement {
  const h = document.createElement("div");
  h.className = "font-group-title";
  h.textContent = text;
  return h;
}

function presetChipsRow(
  presets: { label: string; value: string }[],
  current: string,
  onPick: (val: string) => void,
): HTMLElement {
  const row = document.createElement("div");
  row.className = "form-row";
  row.innerHTML = `<label></label>`;
  const field = document.createElement("div");
  field.className = "field font-preset-chips";
  for (const p of presets) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "font-preset-chip" + (current.toLowerCase().includes(p.label.toLowerCase()) ? " active" : "");
    chip.textContent = p.label;
    chip.onclick = () => onPick(p.value);
    field.append(chip);
  }
  row.append(field);
  return row;
}

function textRow(
  label: string,
  value: string,
  onChange: (v: string) => void,
  placeholder = "",
  type = "text",
): HTMLElement {
  const row = document.createElement("div");
  row.className = "form-row";
  const lbl = document.createElement("label");
  lbl.textContent = label;
  const field = document.createElement("div");
  field.className = "field";
  const input = document.createElement("input");
  input.className = "input-box";
  input.type = type;
  input.value = value;
  input.placeholder = placeholder;
  input.oninput = () => onChange(input.value);
  field.append(input);
  row.append(lbl, field);
  return row;
}

function sliderRow(
  label: string,
  value: number,
  min: number,
  max: number,
  step: number,
  onChange: (v: number) => void,
  format: (v: number) => string,
): HTMLElement {
  const row = document.createElement("div");
  row.className = "form-row";
  const lbl = document.createElement("label");
  lbl.textContent = label;
  const field = document.createElement("div");
  field.className = "field";
  const input = document.createElement("input");
  input.type = "range";
  input.min = String(min);
  input.max = String(max);
  input.step = String(step);
  input.value = String(value);
  const val = document.createElement("span");
  val.style.width = "46px";
  val.style.textAlign = "right";
  val.style.color = "var(--fg-secondary)";
  val.style.fontFamily = "var(--font-mono)";
  val.style.fontVariantNumeric = "tabular-nums";
  val.textContent = format(value);
  input.oninput = () => {
    const num = Number(input.value);
    val.textContent = format(num);
    onChange(num);
  };
  field.append(input, val);
  row.append(lbl, field);
  return row;
}

function colorRow(
  label: string,
  value: string,
  hasOverride: boolean,
  onChange: (hex: string) => void,
  onReset: () => void,
): HTMLElement {
  const row = document.createElement("div");
  row.className = "form-row";
  const lbl = document.createElement("label");
  lbl.textContent = label;
  const field = document.createElement("div");
  field.className = "field";
  const well = document.createElement("input");
  well.type = "color";
  well.className = "color-well";
  well.value = normalizeHex(value);
  const hexSpan = document.createElement("span");
  hexSpan.className = "mono";
  hexSpan.style.fontSize = "11px";
  hexSpan.style.color = "var(--fg-secondary)";
  hexSpan.textContent = well.value.toUpperCase();
  well.oninput = () => {
    hexSpan.textContent = well.value.toUpperCase();
    onChange(well.value);
  };
  field.append(well, hexSpan);
  if (hasOverride) {
    const rst = document.createElement("button");
    rst.type = "button";
    rst.className = "btn-pill-sm";
    rst.textContent = "Reset";
    rst.onclick = onReset;
    field.append(rst);
  }
  row.append(lbl, field);
  return row;
}

function toggleRow(label: string, checked: boolean, onChange: (v: boolean) => void): HTMLElement {
  const row = document.createElement("div");
  row.className = "form-row";
  const lbl = document.createElement("label");
  lbl.textContent = label;
  const field = document.createElement("div");
  field.className = "field";
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "macos-switch" + (checked ? " checked" : "");
  btn.setAttribute("role", "switch");
  btn.setAttribute("aria-checked", String(checked));
  btn.setAttribute("aria-label", label);
  const thumb = document.createElement("span");
  thumb.className = "macos-switch-thumb";
  btn.append(thumb);
  btn.onclick = () => {
    checked = !checked;
    btn.classList.toggle("checked", checked);
    btn.setAttribute("aria-checked", String(checked));
    onChange(checked);
  };
  field.append(btn);
  row.append(lbl, field);
  return row;
}

function normalizeHex(val: string): string {
  const clean = val.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) return clean;
  return "#1e1e1e";
}

function formatEnv(env: Record<string, string>): string {
  return Object.entries(env)
    .map(([k, v]) => `${k}=${v}`)
    .join(", ");
}

function parseEnv(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of raw.split(",")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const k = part.slice(0, eq).trim();
    const v = part.slice(eq + 1).trim();
    if (k) out[k] = v;
  }
  return out;
}
