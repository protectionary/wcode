export interface DiffLine {
  kind: "ctx" | "add" | "del";
  text: string;
}

export interface SideBySideRow {
  leftLine: number | null;
  leftText: string;
  leftKind: "ctx" | "del" | "empty";
  rightLine: number | null;
  rightText: string;
  rightKind: "ctx" | "add" | "empty";
}

function lcsDiff(oldText: string, newText: string, maxLines = 600): { kind: "ctx" | "add" | "del"; text: string; oldLn: number | null; newLn: number | null }[] {
  const a = oldText === "" ? [] : oldText.replace(/\r\n/g, "\n").split("\n");
  const b = newText === "" ? [] : newText.replace(/\r\n/g, "\n").split("\n");

  if (a.length * b.length > 90000) {
    const out: { kind: "ctx" | "add" | "del"; text: string; oldLn: number | null; newLn: number | null }[] = [];
    for (let i = 0; i < Math.min(a.length, maxLines / 2); i++) {
      out.push({ kind: "del", text: a[i], oldLn: i + 1, newLn: null });
    }
    for (let j = 0; j < Math.min(b.length, maxLines / 2); j++) {
      out.push({ kind: "add", text: b[j], oldLn: null, newLn: j + 1 });
    }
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

  const full: { kind: "ctx" | "add" | "del"; text: string; oldLn: number | null; newLn: number | null }[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      full.push({ kind: "ctx", text: a[i], oldLn: i + 1, newLn: j + 1 });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      full.push({ kind: "del", text: a[i], oldLn: i + 1, newLn: null });
      i++;
    } else {
      full.push({ kind: "add", text: b[j], oldLn: null, newLn: j + 1 });
      j++;
    }
  }
  while (i < m) {
    full.push({ kind: "del", text: a[i], oldLn: i + 1, newLn: null });
    i++;
  }
  while (j < n) {
    full.push({ kind: "add", text: b[j], oldLn: null, newLn: j + 1 });
    j++;
  }

  const changedIdx = new Set<number>();
  for (let k = 0; k < full.length; k++) {
    if (full[k].kind === "ctx") continue;
    for (let c = Math.max(0, k - 2); c <= Math.min(full.length - 1, k + 2); c++) {
      changedIdx.add(c);
    }
  }

  const compact = changedIdx.size > 0 ? full.filter((_, idx) => changedIdx.has(idx)) : full.slice(0, 40);
  return compact.slice(0, maxLines);
}

export function computeLineDiff(oldText: string, newText: string, maxLines = 400): DiffLine[] {
  return lcsDiff(oldText, newText, maxLines).map(({ kind, text }) => ({ kind, text }));
}

export function computeSideBySideDiff(oldText: string, newText: string, maxRows = 300): SideBySideRow[] {
  const ops = lcsDiff(oldText, newText, maxRows * 2);
  const rows: SideBySideRow[] = [];
  let idx = 0;

  while (idx < ops.length && rows.length < maxRows) {
    const cur = ops[idx];
    if (cur.kind === "ctx") {
      rows.push({
        leftLine: cur.oldLn,
        leftText: cur.text,
        leftKind: "ctx",
        rightLine: cur.newLn,
        rightText: cur.text,
        rightKind: "ctx",
      });
      idx++;
      continue;
    }

    const dels: typeof ops = [];
    const adds: typeof ops = [];
    while (idx < ops.length && ops[idx].kind === "del") dels.push(ops[idx++]);
    while (idx < ops.length && ops[idx].kind === "add") adds.push(ops[idx++]);

    const count = Math.max(dels.length, adds.length);
    for (let k = 0; k < count && rows.length < maxRows; k++) {
      const d = dels[k];
      const a = adds[k];
      rows.push({
        leftLine: d ? d.oldLn : null,
        leftText: d ? d.text : "",
        leftKind: d ? "del" : "empty",
        rightLine: a ? a.newLn : null,
        rightText: a ? a.text : "",
        rightKind: a ? "add" : "empty",
      });
    }
  }

  return rows;
}

export function countDiffStats(oldText: string, newText: string): { added: number; removed: number } {
  const lines = lcsDiff(oldText, newText, 2000);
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
