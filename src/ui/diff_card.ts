import { computeLineDiff, countDiffStats } from "../diff";
import { icons } from "../icons";
import { basename } from "../state";
import type { TranscriptItem } from "../types";

export interface DiffCallbacks {
  onAccept: (item: TranscriptItem) => void;
  onReject: (item: TranscriptItem) => void;
  onOpenFile: (path: string) => void;
  onComment?: (item: TranscriptItem, comment: string) => void;
}

export function renderDiffCard(item: TranscriptItem, cb: DiffCallbacks): HTMLElement {
  const card = document.createElement("div");
  card.className = "card";

  const oldText = item.oldContent ?? "";
  const newText = item.newContent ?? "";
  const stats = countDiffStats(oldText, newText);
  const path = item.path ?? "file";

  const head = document.createElement("div");
  head.className = "card-head";
  head.innerHTML = `${icons.diff()}<span>${escapeText(basename(path))}</span><span style="color:var(--diff-add-fg);font-weight:400">+${stats.added}</span><span style="color:var(--diff-del-fg);font-weight:400">-${stats.removed}</span>`;

  const badge = document.createElement("span");
  badge.className = "badge";
  badge.textContent = item.status ?? (item.applied ? "applied" : "pending");
  head.append(badge);
  card.append(head);

  const linesEl = document.createElement("div");
  linesEl.className = "diff-lines";
  const diffLines = computeLineDiff(oldText, newText, 220);
  for (const l of diffLines) {
    const row = document.createElement("div");
    row.className = `diff-line ${l.kind}`;
    const sign = document.createElement("span");
    sign.className = "diff-sign";
    sign.textContent = l.kind === "add" ? "+" : l.kind === "del" ? "-" : " ";
    const text = document.createElement("span");
    text.textContent = l.text;
    row.append(sign, text);
    linesEl.append(row);
  }
  card.append(linesEl);

  const actions = document.createElement("div");
  actions.className = "card-actions";

  if (item.status === "pending" || !item.status) {
    const accept = document.createElement("button");
    accept.className = "btn-pill-sm primary";
    accept.innerHTML = `${icons.check()}<span>Accept</span>`;
    accept.onclick = () => cb.onAccept(item);

    const reject = document.createElement("button");
    reject.className = "btn-pill-sm";
    reject.innerHTML = `${icons.close()}<span>Reject</span>`;
    reject.onclick = () => cb.onReject(item);

    actions.append(accept, reject);
  } else if (item.status === "applied") {
    const accept = document.createElement("button");
    accept.className = "btn-pill-sm primary";
    accept.textContent = "Keep";
    accept.onclick = () => cb.onAccept(item);

    const revert = document.createElement("button");
    revert.className = "btn-pill-sm";
    revert.textContent = "Revert";
    revert.onclick = () => cb.onReject(item);

    actions.append(accept, revert);
  }

  const commentBox = document.createElement("div");
  commentBox.className = "diff-comment-box hidden";
  const commentInput = document.createElement("input");
  commentInput.type = "text";
  commentInput.className = "diff-comment-input";
  commentInput.placeholder = `Ask agent to revise ${basename(path)}...`;
  const sendComment = document.createElement("button");
  sendComment.className = "btn-pill-sm primary";
  sendComment.textContent = "Send";
  const submitComment = () => {
    const val = commentInput.value.trim();
    if (!val || !cb.onComment) return;
    commentInput.value = "";
    commentBox.classList.add("hidden");
    cb.onComment(item, val);
  };
  sendComment.onclick = submitComment;
  commentInput.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submitComment();
    } else if (e.key === "Escape") {
      commentBox.classList.add("hidden");
    }
  };
  commentBox.append(commentInput, sendComment);

  if (cb.onComment) {
    const commentBtn = document.createElement("button");
    commentBtn.className = "btn-pill-sm";
    commentBtn.textContent = "Comment";
    commentBtn.onclick = () => {
      commentBox.classList.toggle("hidden");
      if (!commentBox.classList.contains("hidden")) {
        commentInput.focus();
      }
    };
    actions.append(commentBtn);
  }

  const open = document.createElement("button");
  open.className = "btn-pill-sm";
  open.style.marginLeft = "auto";
  open.textContent = "Open";
  open.onclick = () => cb.onOpenFile(path);
  actions.append(open);

  card.append(actions, commentBox);
  return card;
}

function escapeText(str: string): string {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
