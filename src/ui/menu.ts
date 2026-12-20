import { icons } from "../icons";

export interface MenuItemDef {
  label: string;
  icon?: string;
  active?: boolean;
  checked?: boolean;
  danger?: boolean;
  disabled?: boolean;
  shortcut?: string;
  submenu?: MenuEntry[];
  onClick?: () => void;
}

export interface MenuSeparator {
  separator: true;
}

export type MenuEntry = MenuItemDef | MenuSeparator;

let activeMenuEl: HTMLElement | null = null;
let activeSubmenuEl: HTMLElement | null = null;
let activeMenuAnchor: HTMLElement | null = null;

export function closeActiveMenu(): void {
  activeSubmenuEl?.remove();
  activeSubmenuEl = null;
  activeMenuEl?.remove();
  activeMenuEl = null;
  activeMenuAnchor = null;
}

export function showPopupMenu(
  entries: MenuEntry[],
  x: number,
  y: number,
  options?: { title?: string; alignBottom?: boolean; minWidth?: number },
): HTMLElement {
  closeActiveMenu();
  const pop = buildMenuEl(entries, options?.title);
  if (options?.minWidth) pop.style.minWidth = `${options.minWidth}px`;
  pop.style.visibility = "hidden";
  document.body.append(pop);

  const rect = pop.getBoundingClientRect();
  const clampedX = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8));
  const targetY = options?.alignBottom ? y - rect.height : y;
  const clampedY = Math.max(8, Math.min(targetY, window.innerHeight - rect.height - 8));
  pop.style.left = `${clampedX}px`;
  pop.style.top = `${clampedY}px`;
  pop.style.visibility = "visible";

  activeMenuEl = pop;
  return pop;
}

export function showAnchoredMenu(
  anchor: HTMLElement,
  entries: MenuEntry[],
  options?: { title?: string; alignRight?: boolean; above?: boolean; minWidth?: number },
): HTMLElement | null {
  if (activeMenuEl && activeMenuAnchor === anchor) {
    closeActiveMenu();
    return null;
  }
  const r = anchor.getBoundingClientRect();
  const x = options?.alignRight ? r.right - (options?.minWidth ?? 210) : r.left;
  const y = options?.above ? r.top - 6 : r.bottom + 6;
  const pop = showPopupMenu(entries, x, y, {
    title: options?.title,
    alignBottom: options?.above,
    minWidth: options?.minWidth,
  });
  activeMenuAnchor = anchor;
  return pop;
}

function buildMenuEl(entries: MenuEntry[], title?: string): HTMLElement {
  const pop = document.createElement("div");
  pop.className = "popover";
  pop.onclick = (e) => e.stopPropagation();

  if (title) {
    const lbl = document.createElement("div");
    lbl.className = "popover-label";
    lbl.textContent = title;
    pop.append(lbl);
  }

  for (const entry of entries) {
    if ("separator" in entry) {
      const sep = document.createElement("div");
      sep.className = "popover-sep";
      pop.append(sep);
      continue;
    }

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className =
      "popover-item" +
      (entry.active ? " active" : "") +
      (entry.danger ? " danger" : "");
    btn.disabled = Boolean(entry.disabled);

    if (entry.icon) {
      const iconSpan = document.createElement("span");
      iconSpan.className = "popover-item-icon";
      iconSpan.innerHTML = entry.icon;
      btn.append(iconSpan);
    }

    const labelSpan = document.createElement("span");
    labelSpan.textContent = entry.label;
    labelSpan.style.flex = "1";
    labelSpan.style.overflow = "hidden";
    labelSpan.style.textOverflow = "ellipsis";
    btn.append(labelSpan);

    if (entry.checked) {
      const chk = document.createElement("span");
      chk.innerHTML = icons.check();
      btn.append(chk);
    } else if (entry.submenu) {
      const arrow = document.createElement("span");
      arrow.innerHTML = icons.chevRight();
      btn.append(arrow);
    } else if (entry.shortcut) {
      const sc = document.createElement("span");
      sc.textContent = entry.shortcut;
      sc.style.color = "var(--fg-dim)";
      sc.style.fontSize = "11px";
      btn.append(sc);
    }

    if (entry.submenu) {
      btn.onmouseenter = () => {
        activeSubmenuEl?.remove();
        const sub = buildMenuEl(entry.submenu!);
        sub.style.visibility = "hidden";
        document.body.append(sub);
        const br = btn.getBoundingClientRect();
        const sr = sub.getBoundingClientRect();
        const left = br.right + sr.width + 8 < window.innerWidth ? br.right + 4 : Math.max(8, br.left - sr.width - 4);
        const top = Math.max(8, Math.min(br.top - 4, window.innerHeight - sr.height - 8));
        sub.style.left = `${left}px`;
        sub.style.top = `${top}px`;
        sub.style.visibility = "visible";
        activeSubmenuEl = sub;
      };
    } else {
      btn.onmouseenter = () => {
        activeSubmenuEl?.remove();
        activeSubmenuEl = null;
      };
      btn.onclick = () => {
        closeActiveMenu();
        entry.onClick?.();
      };
    }

    pop.append(btn);
  }

  return pop;
}
