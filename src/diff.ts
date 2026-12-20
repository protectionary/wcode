export interface DiffLine {
  kind: "ctx" | "add" | "del";
  text: string;
}

export function computeLineDiff(oldText: string, newText: string, maxLines = 400): DiffLine[] {
  const a = oldText === "" ? [] : oldText.replace(/\r\n/g, "\n").split("\n");
  const b = newText === "" ? [] : newText.replace(/\r\n/g, "\n").split("\n");

  if (a.length * b.length > 90000) {
    const out: DiffLine[] = [];
    for (const line of a.slice(0, maxLines / 2)) out.push({ kind: "del", text: line });
    for (const line of b.slice(0, maxLines / 2)) out.push({ kind: "add", text: line });
    return out;
  }

  const m = a.length;
  const n = b.length;
  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const full: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      full.push({ kind: "ctx", text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      full.push({ kind: "del", text: a[i] });
      i++;
    } else {
      full.push({ kind: "add", text: b[j] });
      j++;
    }
  }
  while (i < m) full.push({ kind: "del", text: a[i++] });
  while (j < n) full.push({ kind: "add", text: b[j++] });

  const changedIdx = new Set<number>();
  for (let k = 0; k < full.length; k++) {
    if (full[k].kind === "ctx") continue;
    for (let c = Math.max(0, k - 2); c <= Math.min(full.length - 1, k + 2); c++) {
      changedIdx.add(c);
    }
  }

  const compact = changedIdx.size > 0 ? full.filter((_, idx) => changedIdx.has(idx)) : full.slice(0, 30);
  return compact.slice(0, maxLines);
}

export function countDiffStats(oldText: string, newText: string): { added: number; removed: number } {
  const lines = computeLineDiff(oldText, newText, 2000);
  let added = 0;
  let removed = 0;
  for (const l of lines) {
    if (l.kind === "add") added++;
    if (l.kind === "del") removed++;
  }
  return { added, removed };
}

export interface ExtractedFileBlock {
  path: string;
  content: string;
}

export function extractFileBlocks(markdown: string): ExtractedFileBlock[] {
  const out: ExtractedFileBlock[] = [];
  const regex = /```file:([^\r\n`]+)\r?\n([\s\S]*?)```/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(markdown)) !== null) {
    const path = match[1].trim();
    if (!path) continue;
    out.push({ path, content: match[2] });
  }
  return out;
}
