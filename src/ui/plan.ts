import { icons } from "../icons";
import { renderMarkdown } from "../markdown";
import { activeConversation, notify, state } from "../state";

export interface PlanCallbacks {
  onSavePlan: () => void;
  onImplementPlan: (approved: boolean) => void;
}

export function renderPlanPane(cb: PlanCallbacks): HTMLElement {
  const conv = activeConversation();
  const pane = document.createElement("div");
  pane.className = "plan-pane";

  const head = document.createElement("div");
  head.className = "pane-header";

  const title = document.createElement("div");
  title.className = "pane-header-title";
  title.innerHTML = `${icons.planDoc()}<span>${escapeText(conv.planTitle || "Implementation Plan")}</span>`;

  const toggle = document.createElement("button");
  toggle.className = "btn-pill-sm";
  toggle.innerHTML = `${state.planEditMode ? icons.planDoc() : icons.edit()}<span>${state.planEditMode ? "Preview" : "Edit"}</span>`;
  toggle.onclick = () => {
    state.planEditMode = !state.planEditMode;
    notify();
  };

  const save = document.createElement("button");
  save.className = "btn-pill-sm";
  save.title = "Save plan to .wcode/plan.md";
  save.innerHTML = `${icons.save()}<span>Save</span>`;
  save.onclick = cb.onSavePlan;

  head.append(title, toggle, save);
  pane.append(head);

  if (state.planEditMode || !conv.planMarkdown.trim()) {
    const ta = document.createElement("textarea");
    ta.className = "plan-textarea";
    ta.placeholder = "# Plan Title\n\n## Context\nDescribe goals and constraints.\n\n## File Changes\n- Modify ...\n\n## Steps\n- [ ] Step 1";
    ta.value = conv.planMarkdown;
    ta.oninput = () => {
      conv.planMarkdown = ta.value;
    };
    pane.append(ta);
  } else {
    const body = document.createElement("div");
    body.className = "plan-body md";
    body.innerHTML = renderMarkdown(conv.planMarkdown);
    pane.append(body);
  }

  return pane;
}

function escapeText(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
