import { describe, expect, it } from "vitest";
import { diffLines } from "./diff";

const kinds = (r: { lines: { kind: string; text: string }[] }) =>
  r.lines.map((l) => `${l.kind}:${l.text}`).join(" | ");

describe("diffLines", () => {
  it("reports no changes for identical input", () => {
    const r = diffLines("a\nb\nc", "a\nb\nc");
    expect(r.changed).toBe(false);
    expect(r.added).toBe(0);
    expect(r.removed).toBe(0);
    expect(r.lines.every((l) => l.kind === "equal")).toBe(true);
  });

  it("handles empty old vs non-empty new", () => {
    const r = diffLines("", "a\nb");
    expect(r.changed).toBe(true);
    expect(r.added).toBe(2);
    expect(r.removed).toBe(0);
  });

  it("handles non-empty old vs empty new", () => {
    const r = diffLines("a\nb", "");
    expect(r.removed).toBe(2);
    expect(r.added).toBe(0);
  });

  it("handles a single insertion", () => {
    const r = diffLines("a\nb\nc", "a\nX\nb\nc");
    expect(kinds(r)).toBe("equal:a | added:X | equal:b | equal:c");
    expect(r.added).toBe(1);
    expect(r.removed).toBe(0);
  });

  it("handles a single deletion", () => {
    const r = diffLines("a\nb\nc", "a\nc");
    expect(kinds(r)).toBe("equal:a | removed:b | equal:c");
    expect(r.added).toBe(0);
    expect(r.removed).toBe(1);
  });

  it("handles a substitution", () => {
    const r = diffLines("a\nb\nc", "a\nB\nc");
    expect(r.added).toBe(1);
    expect(r.removed).toBe(1);
    expect(r.lines.filter((l) => l.kind !== "equal").length).toBe(2);
  });

  it("handles a moved line without spurious noise", () => {
    // LCS keeps a longest common subsequence intact: a single line swap should
    // report exactly one removal and one addition, with no other churn.
    const r = diffLines("a\nb\nc\nd", "a\nc\nb\nd");
    const nonEqual = r.lines.filter((l) => l.kind !== "equal");
    expect(nonEqual.length).toBe(2);
    expect(r.removed).toBe(1);
    expect(r.added).toBe(1);
    // The equal lines form a common subsequence of both inputs.
    const equalTexts = r.lines.filter((l) => l.kind === "equal").map((l) => l.text);
    expect(equalTexts).toEqual(["a", "c", "d"]);
    // Applying the patch to the old text reproduces the new text.
    const rebuilt = r.lines
      .map((l) => (l.kind === "removed" ? null : l.text))
      .filter((t): t is string => t !== null)
      .join("\n");
    expect(rebuilt).toBe("a\nc\nb\nd");
  });

  it("handles many changes", () => {
    const oldLines = Array.from({ length: 100 }, (_, i) => `line ${i}`);
    const newLines = oldLines.map((l, i) => (i % 2 === 0 ? l.replace(/\d+$/, "X") : l));
    const r = diffLines(oldLines.join("\n"), newLines.join("\n"));
    expect(r.removed).toBe(50);
    expect(r.added).toBe(50);
    // Every equal line preserves order.
    const equalTexts = r.lines.filter((l) => l.kind === "equal").map((l) => l.text);
    expect(equalTexts).toEqual(oldLines.filter((_, i) => i % 2 === 1));
  });

  it("is stable on empty inputs", () => {
    expect(diffLines("", "").changed).toBe(false);
    expect(diffLines("", "").lines).toHaveLength(0);
  });

  it("tracks line numbers on each side", () => {
    const r = diffLines("1\n2\n3", "1\nx\n3");
    const removed = r.lines.find((l) => l.kind === "removed");
    const added = r.lines.find((l) => l.kind === "added");
    expect(removed?.oldNo).toBe(2);
    expect(added?.newNo).toBe(2);
  });
});
describe("diffLines round-trip", () => {
  it("rebuilds the new text from equal + added lines", () => {
    const oldText = "alpha\nbeta\ngamma\ndelta\nepsilon";
    const newText = "alpha\nBETA\ngamma\ndelta2\nepsilon\nzeta";
    const r = diffLines(oldText, newText);
    const rebuilt = r.lines
      .map((l) => (l.kind === "removed" ? null : l.text))
      .filter((t): t is string => t !== null)
      .join("\n");
    expect(rebuilt).toBe(newText);
  });

  it("handles pure insertion in the middle", () => {
    const r = diffLines("a\nc\nd", "a\nb\nc\nd");
    expect(r.added).toBe(1);
    expect(r.removed).toBe(0);
  });

  it("handles pure deletion in the middle", () => {
    const r = diffLines("a\nb\nc\nd", "a\nc\nd");
    expect(r.removed).toBe(1);
    expect(r.added).toBe(0);
  });
});

describe("diffLines large inputs", () => {
  it("falls back cheaply when the changed middle is too large for the DP table", () => {
    const oldLines = Array.from({ length: 1200 }, (_, i) => `old ${i}`);
    const newLines = Array.from({ length: 1200 }, (_, i) => `new ${i}`);
    const r = diffLines(oldLines.join("\n"), newLines.join("\n"));
    expect(r.changed).toBe(true);
    expect(r.removed).toBe(1200);
    expect(r.added).toBe(1200);
  });
});
