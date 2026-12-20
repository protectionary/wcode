import { icons } from "../icons";
import { api } from "../ipc";
import { applyAppearanceVars, DEFAULT_CONFIG, getColorScheme, notify, setColorScheme, state } from "../state";
import type { ProviderKind, ProviderProfile } from "../types";
import { TOOLBAR_CATALOG } from "./toolbar";

const THEME_PRESETS = [
  { id: "xcode", label: "Xcode Dark", lightLabel: "Xcode Light", bg: "#1e1e1e", lightBg: "#ffffff", bars: ["#e5e5e7", "#8e8e93", "#636366"], lightBars: ["#1d1d1f", "#6e6e73", "#a1a1a6"] },
  { id: "graphite", label: "Graphite", lightLabel: "Graphite", bg: "#222224", lightBg: "#f7f7f9", bars: ["#e5e5e7", "#9a9aa0", "#6c6c72"], lightBars: ["#1d1d1f", "#68686e", "#9e9ea4"] },
  { id: "dusk", label: "Dusk", lightLabel: "Dusk", bg: "#1e2028", lightBg: "#f4f5fa", bars: ["#e5e5e7", "#9298a8", "#646978"], lightBars: ["#1d1f29", "#606678", "#989eb0"] },
  { id: "midnight", label: "Midnight", lightLabel: "Midnight", bg: "#181c22", lightBg: "#f0f4f8", bars: ["#e5e5e7", "#8c96a6", "#5f6876"], lightBars: ["#182028", "#5b6778", "#92a0b0"] },
  { id: "slate", label: "Slate", lightLabel: "Slate", bg: "#1c2025", lightBg: "#f3f5f7", bars: ["#e5e5e7", "#929aa4", "#626a74"], lightBars: ["#1c2127", "#5e6873", "#949ea8"] },
  { id: "ash", label: "Ash", lightLabel: "Ash", bg: "#242426", lightBg: "#f5f4f2", bars: ["#e5e5e7", "#98989e", "#6a6a70"], lightBars: ["#242321", "#6c6a66", "#a29f9a"] },
];

const FONT_PRESETS = [
  { label: "SF Mono", value: `"SF Mono", ui-monospace, Menlo, monospace` },
  { label: "JetBrains Mono", value: `"JetBrains Mono", ui-monospace, Menlo, monospace` },
  { label: "Cascadia Code", value: `"Cascadia Code", ui-monospace, Consolas, monospace` },
];

export function openAppearanceModal(
  onQuietChanged: (enabled: boolean) => void,
  onFontChanged?: () => void,
): void {
  let tab: "theme" | "fonts" | "editor" = "theme";

  const backdrop = makeBackdrop();
  const modal = document.createElement("div");
  modal.className = "modal";
  backdrop.append(modal);

  const render = () => {
    modal.innerHTML = "";
    const head = document.createElement("div");
    head.className = "modal-head";
    head.innerHTML = `<h2>Appearance</h2>`;
    const closeX = document.createElement("button");
    closeX.className = "sidebar-icon-tab";
    closeX.innerHTML = icons.close();
    closeX.onclick = () => backdrop.remove();
    head.append(closeX);
    modal.append(head);

    const body = document.createElement("div");
    body.className = "modal-body appearance-body";

    const preview = document.createElement("pre");
    preview.className = "preview-code";
    preview.innerHTML = `<span style="color:var(--syn-comment)">// wcode workspace configuration</span>\n<span style="color:var(--syn-keyword)">final class</span> <span style="color:var(--syn-type)">Workspace</span> {\n    <span style="color:var(--syn-keyword)">let</span> <span style="color:var(--syn-ident)">name</span> = <span style="color:var(--syn-string)">"wcode"</span>\n}`;
    body.append(preview);

    const seg = document.createElement("div");
    seg.className = "segmented";
    for (const id of ["theme", "fonts", "editor"] as const) {
      const b = document.createElement("button");
      b.className = tab === id ? "active" : "";
      b.textContent = id[0].toUpperCase() + id.slice(1);
      b.onclick = () => {
        tab = id;
        render();
      };
      seg.append(b);
    }
    body.append(seg);

    const pane = document.createElement("div");
    pane.className = "appearance-tab-pane";

    if (tab === "theme") {
      const scheme = getColorScheme();
      const isLight = scheme === "light";

      const modeRow = document.createElement("div");
      modeRow.className = "form-row";
      modeRow.innerHTML = `<label>Appearance Mode</label>`;
      const mField = document.createElement("div");
      mField.className = "field";
      const modeGroup = document.createElement("div");
      modeGroup.className = "glass-choice-group";
      for (const m of ["dark", "light"] as const) {
        const b = document.createElement("button");
        b.className = "glass-choice-btn" + (scheme === m ? " active" : "");
        b.innerHTML = `${m === "dark" ? icons.moon() : icons.sun()}<span>${m === "dark" ? "Dark" : "Light"}</span>`;
        b.onclick = () => {
          setColorScheme(m);
          applyAppearanceVars();
          render();
        };
        modeGroup.append(b);
      }
      mField.append(modeGroup);
      modeRow.append(mField);
      pane.append(modeRow);

      const grid = document.createElement("div");
      grid.className = "preset-grid";
      for (const preset of THEME_PRESETS) {
        const card = document.createElement("button");
        const isMatch =
          state.config.appearance.themePreset === preset.id ||
          (preset.id === "xcode" && state.config.appearance.themePreset === "obsidian");
        const bg = isLight ? preset.lightBg : preset.bg;
        const bars = isLight ? preset.lightBars : preset.bars;
        const label = isLight ? preset.lightLabel : preset.label;
        card.className = "preset-card" + (isMatch ? " active" : "");
        card.innerHTML = `<div class="preset-swatch" style="background:${bg};border:1px solid ${isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.06)"}">
          <div class="preset-bar" style="width:55%;background:${bars[0]}"></div>
          <div class="preset-bar" style="width:82%;background:${bars[1]}"></div>
          <div class="preset-bar" style="width:40%;background:${bars[2]}"></div>
        </div><span style="font-size:11.5px">${label}</span>`;
        card.onclick = () => {
          state.config.appearance.themePreset = preset.id;
          applyAppearanceVars();
          render();
        };
        grid.append(card);
      }
      pane.append(grid);

      pane.append(
        sliderRow(
          "Text Intensity",
          state.config.appearance.textIntensity,
          0.25,
          1,
          0.02,
          (v) => {
            state.config.appearance.textIntensity = v;
            applyAppearanceVars();
          },
          (v) => `${Math.round(v * 100)}%`,
        ),
        sliderRow(
          "Background Intensity",
          state.config.appearance.backgroundIntensity,
          0.2,
          1,
          0.02,
          (v) => {
            state.config.appearance.backgroundIntensity = v;
            applyAppearanceVars();
          },
          (v) => `${Math.round(v * 100)}%`,
        ),
      );

      const glassRow = document.createElement("div");
      glassRow.className = "form-row";
      glassRow.innerHTML = `<label>Window Glass</label>`;
      const gField = document.createElement("div");
      gField.className = "field";
      const glassGroup = document.createElement("div");
      glassGroup.className = "glass-choice-group";
      for (const mode of ["acrylic", "mica"] as const) {
        const b = document.createElement("button");
        b.className = "glass-choice-btn" + (state.config.appearance.glassMode === mode ? " active" : "");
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
      pane.append(glassRow);
    }

    if (tab === "fonts") {
      const fam = textRow("Font Family", state.config.appearance.fontFamily, (v) => {
        state.config.appearance.fontFamily = v;
        applyAppearanceVars();
        onFontChanged?.();
        syncFontChips();
      });
      const chipsRow = document.createElement("div");
      chipsRow.className = "form-row font-preset-row";
      chipsRow.innerHTML = `<label></label>`;
      const chipsField = document.createElement("div");
      chipsField.className = "field font-preset-chips";
      const chipBtns: HTMLButtonElement[] = [];
      const syncFontChips = () => {
        const current = state.config.appearance.fontFamily.toLowerCase();
        for (let i = 0; i < FONT_PRESETS.length; i++) {
          const match = current.includes(FONT_PRESETS[i].label.toLowerCase());
          chipBtns[i].classList.toggle("active", match);
        }
      };
      for (const preset of FONT_PRESETS) {
        const chip = document.createElement("button");
        chip.className = "font-preset-chip";
        chip.textContent = preset.label;
        chip.onclick = () => {
          state.config.appearance.fontFamily = preset.value;
          const inp = fam.querySelector("input");
          if (inp) inp.value = preset.value;
          applyAppearanceVars();
          onFontChanged?.();
          syncFontChips();
        };
        chipBtns.push(chip);
        chipsField.append(chip);
      }
      syncFontChips();
      chipsRow.append(chipsField);

      const size = sliderRow(
        "Font Size",
        state.config.appearance.fontSize,
        10,
        22,
        1,
        (v) => {
          state.config.appearance.fontSize = Math.round(v);
          applyAppearanceVars();
          onFontChanged?.();
        },
        (v) => `${Math.round(v)}px`,
      );
      const lh = sliderRow("Line Height", state.config.appearance.lineHeight, 1.2, 2.0, 0.05, (v) => {
        state.config.appearance.lineHeight = Number(v.toFixed(2));
        applyAppearanceVars();
        onFontChanged?.();
      });
      const lig = toggleRow("Font Ligatures", state.config.appearance.ligatures, (v) => {
        state.config.appearance.ligatures = v;
        applyAppearanceVars();
        onFontChanged?.();
      });
      pane.append(fam, chipsRow, size, lh, lig);
    }

    if (tab === "editor") {
      pane.append(
        toggleRow("Quiet Inline Diagnostics", state.config.appearance.quietDiagnostics, (v) => {
          state.config.appearance.quietDiagnostics = v;
          onQuietChanged(v);
        }),
        textRow("Run / Build Command", state.config.runCommand, (v) => {
          state.config.runCommand = v;
        }),
      );
    }

    body.append(pane);
    modal.append(body);

    const foot = document.createElement("div");
    foot.className = "modal-foot";
    const done = document.createElement("button");
    done.className = "btn-pill-sm primary";
    done.textContent = "Done";
    done.onclick = async () => {
      await api.saveConfig(state.config).catch(() => {});
      notify();
      backdrop.remove();
    };
    foot.append(done);
    modal.append(foot);
  };

  render();
  document.body.append(backdrop);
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
    closeX.className = "sidebar-icon-tab";
    closeX.innerHTML = icons.close();
    closeX.onclick = () => backdrop.remove();
    head.append(closeX);
    modal.append(head);

    const body = document.createElement("div");
    body.className = "modal-body";

    const hint = document.createElement("p");
    hint.style.color = "var(--fg-muted)";
    hint.style.fontSize = "11.5px";
    hint.textContent = "Toggle items and reorder the active toolbar strip below.";
    body.append(hint);

    const grid = document.createElement("div");
    grid.className = "tb-grid";
    for (const def of TOOLBAR_CATALOG) {
      const enabled = state.config.toolbarItems.includes(def.id);
      const card = document.createElement("button");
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
    orderLbl.textContent = "Active Order (drag to reorder)";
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
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", String(idx));
        }
      };
      chip.ondragover = (e) => {
        e.preventDefault();
        if (dragFromIdx === null || dragFromIdx === idx) return;
        chip.classList.add("drag-over");
      };
      chip.ondragleave = () => {
        chip.classList.remove("drag-over");
      };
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
    reset.className = "btn-pill-sm btn-secondary";
    reset.textContent = "Reset Default";
    reset.onclick = () => {
      state.config.toolbarItems = [...DEFAULT_CONFIG.toolbarItems];
      notify();
      render();
    };
    const done = document.createElement("button");
    done.className = "btn-pill-sm btn-primary-strong";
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

export function openProvidersModal(): void {
  const profiles: ProviderProfile[] = structuredClone(state.config.providers);
  let selectedId = state.config.activeProviderId || profiles[0]?.id || "";

  const backdrop = makeBackdrop();
  const modal = document.createElement("div");
  modal.className = "modal";
  modal.style.width = "760px";
  backdrop.append(modal);

  const render = () => {
    modal.innerHTML = "";
    const head = document.createElement("div");
    head.className = "modal-head";
    head.innerHTML = `<h2>Agent Providers</h2>`;
    const closeX = document.createElement("button");
    closeX.className = "sidebar-icon-tab";
    closeX.innerHTML = icons.close();
    closeX.onclick = () => backdrop.remove();
    head.append(closeX);
    modal.append(head);

    const body = document.createElement("div");
    body.className = "modal-body";
    body.style.flexDirection = "row";
    body.style.padding = "0";
    body.style.gap = "0";

    const listCol = document.createElement("div");
    listCol.style.width = "210px";
    listCol.style.borderRight = "1px solid var(--hairline)";
    listCol.style.padding = "10px";
    listCol.style.display = "flex";
    listCol.style.flexDirection = "column";
    listCol.style.gap = "4px";
    listCol.style.flexShrink = "0";

    for (const p of profiles) {
      const btn = document.createElement("button");
      btn.className = "popover-item" + (p.id === selectedId ? " active" : "");
      btn.innerHTML = `<div style="flex:1;min-width:0;display:flex;flex-direction:column"><span style="font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escapeText(p.name)}</span><span style="font-size:10px;color:var(--fg-muted)">${p.kind.toUpperCase()}</span></div>`;
      btn.onclick = () => {
        selectedId = p.id;
        render();
      };
      listCol.append(btn);
    }

    const addBtn = document.createElement("button");
    addBtn.className = "btn-pill-sm";
    addBtn.style.marginTop = "8px";
    addBtn.style.justifyContent = "center";
    addBtn.innerHTML = `${icons.plus()}<span>Add Profile</span>`;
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
      selectedId = id;
      render();
    };
    listCol.append(addBtn);

    const formCol = document.createElement("div");
    formCol.style.flex = "1";
    formCol.style.padding = "16px";
    formCol.style.display = "flex";
    formCol.style.flexDirection = "column";
    formCol.style.gap = "10px";
    formCol.style.overflowY = "auto";

    const current = profiles.find((p) => p.id === selectedId);
    if (current) {
      formCol.append(
        textRow("Display Name", current.name, (v) => { current.name = v; }),
      );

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
      formCol.append(kindRow);

      if (current.kind === "acp") {
        formCol.append(
          textRow("Command", current.command, (v) => { current.command = v; }, "agy"),
          textRow("Args (space-sep)", current.args.join(" "), (v) => {
            current.args = v.trim() ? v.trim().split(/\s+/) : [];
          }, "acp"),
          textRow("Env (KEY=VAL,...)", formatEnv(current.env), (v) => {
            current.env = parseEnv(v);
          }, "MY_VAR=value"),
        );
      } else {
        formCol.append(
          textRow(
            "Base URL",
            current.baseUrl,
            (v) => { current.baseUrl = v; },
            current.kind === "gemini"
              ? "https://generativelanguage.googleapis.com/v1beta"
              : "http://localhost:11434/v1",
          ),
          textRow("Model", current.model, (v) => { current.model = v; }),
          textRow("API Key (optional)", current.apiKey, (v) => { current.apiKey = v; }, "Leave empty to use env var", "password"),
          textRow("API Key Env Var", current.apiKeyEnv, (v) => { current.apiKeyEnv = v; }, current.kind === "gemini" ? "GEMINI_API_KEY" : "OPENAI_API_KEY"),
        );
      }

      if (profiles.length > 1) {
        const delRow = document.createElement("div");
        delRow.style.marginTop = "6px";
        const del = document.createElement("button");
        del.className = "btn-pill-sm";
        del.style.color = "var(--diff-del-fg)";
        del.textContent = "Delete Profile";
        del.onclick = () => {
          const idx = profiles.findIndex((p) => p.id === current.id);
          if (idx >= 0) profiles.splice(idx, 1);
          selectedId = profiles[0]?.id ?? "";
          render();
        };
        delRow.append(del);
        formCol.append(delRow);
      }
    }

    body.append(listCol, formCol);
    modal.append(body);

    const foot = document.createElement("div");
    foot.className = "modal-foot";
    const cancel = document.createElement("button");
    cancel.className = "btn-pill-sm";
    cancel.textContent = "Cancel";
    cancel.onclick = () => backdrop.remove();
    const save = document.createElement("button");
    save.className = "btn-pill-sm primary";
    save.textContent = "Save Profiles";
    save.onclick = async () => {
      state.config.providers = profiles;
      if (!profiles.some((p) => p.id === state.config.activeProviderId)) {
        state.config.activeProviderId = profiles[0]?.id ?? "";
      }
      await api.saveConfig(state.config).catch(() => {});
      await api.agentSwitchProvider().catch(() => {});
      notify();
      backdrop.remove();
    };
    foot.append(cancel, save);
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
  format: (v: number) => string = (v) => String(v),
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
  val.style.width = "42px";
  val.style.textAlign = "right";
  val.style.color = "var(--fg-secondary)";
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

function escapeText(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
