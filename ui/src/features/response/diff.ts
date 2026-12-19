export type DiffLineKind = "equal" | "added" | "removed";

export interface DiffLine {
  kind: DiffLineKind;
  text: string;
  /** 1-based line number within its side, for the gutter. */
  oldNo?: number;
  newNo?: number;
}

export interface DiffResult {
  lines: DiffLine[];
  added: number;
  removed: number;
  changed: boolean;
}

/** Above this many (old × new) cells, fall back to a cheap all-removed/all-added diff. */
const MAX_DIFF_CELLS = 1_000_000;

/**
 * Split into lines. An empty string is zero lines; a trailing newline is a
 * terminator, not an extra empty line.
 */
function splitLines(text: string): string[] {
  if (text === "") return [];
  const parts = text.split("\n");
  if (parts.length > 0 && parts[parts.length - 1] === "") parts.pop();
  return parts;
}

type Op = { type: "equal" | "delete" | "add"; oldIdx: number; newIdx: number };

/**
 * Line diff via the longest-common-subsequence (LCS) dynamic program, after
 * trimming the common prefix/suffix so typical edits only diff the changed
 * middle.
 *
 * The DP is O(N*M) in the *changed middle*; if that exceeds `MAX_DIFF_CELLS`
 * (e.g. two large, wholly different bodies) we skip the table and mark the
 * middle as removed+added, so the UI never hangs or allocates a huge table.
 */
export function diffLines(oldText: string, newText: string): DiffResult {
  const oldLines = splitLines(oldText);
  const newLines = splitLines(newText);

  // Trim the common prefix and suffix so small edits on large bodies stay cheap.
  let prefix = 0;
  while (
    prefix < oldLines.length &&
    prefix < newLines.length &&
    oldLines[prefix] === newLines[prefix]
  ) {
    prefix++;
  }
  let suffix = 0;
  while (
    suffix < oldLines.length - prefix &&
    suffix < newLines.length - prefix &&
    oldLines[oldLines.length - 1 - suffix] === newLines[newLines.length - 1 - suffix]
  ) {
    suffix++;
  }

  const oldMid = oldLines.slice(prefix, oldLines.length - suffix);
  const newMid = newLines.slice(prefix, newLines.length - suffix);
  const midOps =
    oldMid.length * newMid.length <= MAX_DIFF_CELLS
      ? lcsOps(oldMid, newMid)
      : fallbackOps(oldMid, newMid);

  const lines: DiffLine[] = [];
  for (let i = 0; i < prefix; i++) {
    lines.push({ kind: "equal", text: oldLines[i], oldNo: i + 1, newNo: i + 1 });
  }
  let oldNo = prefix + 1;
  let newNo = prefix + 1;
  for (const op of midOps) {
    if (op.type === "equal") {
      lines.push({ kind: "equal", text: oldMid[op.oldIdx], oldNo, newNo });
      oldNo++;
      newNo++;
    } else if (op.type === "delete") {
      lines.push({ kind: "removed", text: oldMid[op.oldIdx], oldNo });
      oldNo++;
    } else {
      lines.push({ kind: "added", text: newMid[op.newIdx], newNo });
      newNo++;
    }
  }
  for (let i = 0; i < suffix; i++) {
    lines.push({
      kind: "equal",
      text: oldLines[oldLines.length - suffix + i],
      oldNo: oldLines.length - suffix + i + 1,
      newNo: newLines.length - suffix + i + 1,
    });
  }

  const added = lines.filter((l) => l.kind === "added").length;
  const removed = lines.filter((l) => l.kind === "removed").length;
  return { lines, added, removed, changed: added > 0 || removed > 0 };
}

/** Cheap fallback for bodies too large to diff with the DP table. */
function fallbackOps(oldMid: string[], newMid: string[]): Op[] {
  return [
    ...oldMid.map((_, i) => ({ type: "delete" as const, oldIdx: i, newIdx: 0 })),
    ...newMid.map((_, i) => ({ type: "add" as const, oldIdx: 0, newIdx: i })),
  ];
}

/**
 * Compute the LCS op list. Uses a full DP table of LCS lengths, then walks
 * back from the end to emit ops in forward order.
 */
function lcsOps(oldLines: string[], newLines: string[]): Op[] {
  const n = oldLines.length;
  const m = newLines.length;
  if (n === 0) {
    return newLines.map((_, i) => ({ type: "add" as const, oldIdx: 0, newIdx: i }));
  }
  if (m === 0) {
    return oldLines.map((_, i) => ({ type: "delete" as const, oldIdx: i, newIdx: 0 }));
  }

  // LCS lengths; (n+1) x (m+1), last row/column are 0.
  const dp: Uint32Array = new Uint32Array((n + 1) * (m + 1));
  const at = (i: number, j: number) => i * (m + 1) + j;
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[at(i, j)] =
        oldLines[i] === newLines[j]
          ? dp[at(i + 1, j + 1)] + 1
          : Math.max(dp[at(i + 1, j)], dp[at(i, j + 1)]);
    }
  }

  const ops: Op[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (oldLines[i] === newLines[j]) {
      ops.push({ type: "equal", oldIdx: i, newIdx: j });
      i++;
      j++;
    } else if (dp[at(i + 1, j)] >= dp[at(i, j + 1)]) {
      ops.push({ type: "delete", oldIdx: i, newIdx: j });
      i++;
    } else {
      ops.push({ type: "add", oldIdx: i, newIdx: j });
      j++;
    }
  }
  while (i < n) ops.push({ type: "delete", oldIdx: i++, newIdx: j });
  while (j < m) ops.push({ type: "add", oldIdx: i, newIdx: j++ });
  return ops;
}
