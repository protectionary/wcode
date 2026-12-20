import { computeSideBySideDiff, countDiffStats } from "../diff";
import { fileIcon } from "../icons";
import { basename, notify } from "../state";
import type { TranscriptItem } from "../types";

export interface DiffCallbacks {
  onAccept: (item: TranscriptItem) => void;
  onReject: (item: TranscriptItem) => void;
  onOpenFile: (path: string) => void;
  onComment?: (item: TranscriptItem, comment: string, target?: string) => void;
}

export function renderDiffCard(item: TranscriptItem, cb: DiffCallbacks): HTMLElement {
  const card = document.createElement("div");
  card.className = "diff-card";

  const oldText = item.oldContent ?? "";
  const newText = item.newContent ?? "";
  const stats = countDiffStats(oldText, newText);
  const path = item.path ?? "file";

  const head = document.createElement("div");
  head.className = "diff-card-head";

  const fileWrap = document.createElement("div");
  fileWrap.className = "diff-card-file-wrap";
  const ico = document.createElement("span");
  ico.className = "diff-card-ico";
  ico.innerHTML = fileIcon(basename(path));
  const nameSpan = document.createElement("span");
  nameSpan.className = "diff-card-file";
  nameSpan.textContent = basename(path);
  fileWrap.append(ico, nameSpan);

  const metaWrap = document.createElement("div");
  metaWrap.className = "diff-card-stats";
  const addSpan = document.createElement("span");
  addSpan.className = "diff-stat add";
  addSpan.textContent = `+${stats.added}`;
  const delSpan = document.createElement("span");
  delSpan.className = "diff-stat del";
  delSpan.textContent = `-${stats.removed}`;
  const badge = document.createElement("span");
  const st = (item.status ?? (item.applied ? "Applied" : "Pending")).toLowerCase();
  badge.className = `diff-status-pill ${st}`;
  badge.textContent = item.status ?? (item.applied ? "Applied" : "Pending");
  metaWrap.append(addSpan, delSpan, badge);

  head.append(fileWrap, metaWrap);
  card.append(head);

  let selectedTarget = "";
  const commentBox = document.createElement("div");
  commentBox.className = "diff-comment-box hidden";
  const commentInput = document.createElement("input");
  commentInput.type = "text";
  commentInput.className = "diff-comment-input";
  commentInput.placeholder = `Annotate ${basename(path)}…`;
  const addNoteBtn = document.createElement("button");
  addNoteBtn.type = "button";
  addNoteBtn.className = "btn-pill-sm";
  addNoteBtn.textContent = "Attach";
  const sendBtn = document.createElement("button");
  sendBtn.type = "button";
  sendBtn.className = "btn-pill-sm primary";
  sendBtn.textContent = "Send";

  const attachNote = () => {
    const val = commentInput.value.trim();
    if (!val) return;
    item.annotations = item.annotations ?? [];
    item.annotations.push({
      id: crypto.randomUUID(),
      target: selectedTarget || basename(path),
      text: val,
      createdAt: Date.now(),
    });
    commentInput.value = "";
    selectedTarget = "";
    commentBox.classList.add("hidden");
    notify();
  };

  const submitNow = () => {
    const val = commentInput.value.trim();
    if (!val || !cb.onComment) return;
    const tgt = selectedTarget || basename(path);
    commentInput.value = "";
    selectedTarget = "";
    commentBox.classList.add("hidden");
    cb.onComment(item, val, tgt);
  };

  addNoteBtn.onclick = attachNote;
  sendBtn.onclick = submitNow;
  commentInput.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      if (e.shiftKey) attachNote();
      else submitNow();
    } else if (e.key === "Escape") {
      commentBox.classList.add("hidden");
    }
  };
  commentBox.append(commentInput, addNoteBtn, sendBtn);

  const sbsWrap = document.createElement("div");
  sbsWrap.className = "sbs-diff-wrap";
  const table = document.createElement("table");
  table.className = "sbs-diff-grid";
  const tbody = document.createElement("tbody");
  const rows = computeSideBySideDiff(oldText, newText, 240);

  for (const row of rows) {
    const tr = document.createElement("tr");

    const lLn = document.createElement("td");
    lLn.className = "ln" + (row.leftKind === "del" ? " del" : "");
    lLn.textContent = row.leftLine !== null ? String(row.leftLine) : "";

    const lCode = document.createElement("td");
    lCode.className = "code-cell" + (row.leftKind === "del" ? " del" : "");
    lCode.textContent = row.leftText || " ";

    const rLn = document.createElement("td");
    rLn.className = "ln side-sep" + (row.rightKind === "add" ? " add" : "");
    rLn.textContent = row.rightLine !== null ? String(row.rightLine) : "";

    const rCode = document.createElement("td");
    rCode.className = "code-cell" + (row.rightKind === "add" ? " add" : "");
    rCode.textContent = row.rightText || " ";

    const pickTarget = (label: string, snippet: string) => {
      selectedTarget = `${label}: ${snippet.trim().slice(0, 40)}`;
      commentInput.placeholder = `Note on ${label}…`;
      commentBox.classList.remove("hidden");
      commentInput.focus();
    };

    lCode.onclick = () => pickTarget(`Old L${row.leftLine ?? 0}`, row.leftText);
    rCode.onclick = () => pickTarget(`New L${row.rightLine ?? 0}`, row.rightText);

    tr.append(lLn, lCode, rLn, rCode);
    tbody.append(tr);
  }

  table.append(tbody);
  sbsWrap.append(table);
  card.append(sbsWrap);

  if (item.annotations && item.annotations.length > 0) {
    const annList = document.createElement("div");
    annList.className = "diff-annotations-list";
    for (const ann of item.annotations) {
      const chip = document.createElement("div");
      chip.className = "annotation-chip";
      const body = document.createElement("div");
      body.innerHTML = `<div class="annotation-ref">${escapeText(ann.target)}</div><div>${escapeText(ann.text)}</div>`;
      const rm = document.createElement("button");
      rm.type = "button";
      rm.className = "tab-close";
      rm.textContent = "×";
      rm.onclick = () => {
        item.annotations = (item.annotations ?? []).filter((x) => x.id !== ann.id);
        notify();
      };
      chip.append(body, rm);
      annList.append(chip);
    }
    card.append(annList);
  }

  const actions = document.createElement("div");
  actions.className = "diff-card-actions";

  if (!item.status || item.status === "pending") {
    const accept = document.createElement("button");
    accept.type = "button";
    accept.className = "btn-pill-sm primary";
    accept.textContent = "Accept";
    accept.onclick = () => cb.onAccept(item);

    const reject = document.createElement("button");
    reject.type = "button";
    reject.className = "btn-pill-sm";
    reject.textContent = "Reject";
    reject.onclick = () => cb.onReject(item);

    actions.append(accept, reject);
  } else if (item.status === "applied") {
    const keep = document.createElement("button");
    keep.type = "button";
    keep.className = "btn-pill-sm primary";
    keep.textContent = "Keep";
    keep.onclick = () => cb.onAccept(item);

    const revert = document.createElement("button");
    revert.type = "button";
    revert.className = "btn-pill-sm";
    revert.textContent = "Revert";
    revert.onclick = () => cb.onReject(item);

    actions.append(keep, revert);
  }

  const annotateBtn = document.createElement("button");
  annotateBtn.type = "button";
  annotateBtn.className = "btn-pill-sm";
  annotateBtn.textContent = "Annotate";
  annotateBtn.onclick = () => {
    commentBox.classList.toggle("hidden");
    if (!commentBox.classList.contains("hidden")) commentInput.focus();
  };
  actions.append(annotateBtn);

  const openBtn = document.createElement("button");
  openBtn.type = "button";
  openBtn.className = "btn-pill-sm";
  openBtn.style.marginLeft = "auto";
  openBtn.textContent = "Open File";
  openBtn.onclick = () => cb.onOpenFile(path);
  actions.append(openBtn);

  card.append(actions, commentBox);
  return card;
}

function escapeText(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
