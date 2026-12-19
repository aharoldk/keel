import { useMemo, useState } from "react";
import { ClipboardPaste, Copy, X } from "lucide-react";
import { writeText, readText } from "@tauri-apps/plugin-clipboard-manager";
import { diffLines } from "@/features/response/diff";
import type { SendResult } from "@/api/types";
import { useKeel } from "@/state/store";
import { Button, IconButton } from "@/components/ui";
import { cn } from "@/utils";

/**
 * Diff the current response body against a baseline the user pastes in.
 *
 * Keel's history deliberately stores no response bodies (only the unresolved
 * URL template, so secrets never leak), so "compare last time" can't be
 * automatic. The flow is: copy the response you want to keep as baseline,
 * then on the next send come back here and paste it.
 *
 * `baseline` is controlled by the parent so it survives switching response
 * tabs (which unmount this pane).
 */
export default function DiffPane({
  result,
  baseline,
  onBaselineChange,
}: {
  result: SendResult;
  baseline: string;
  onBaselineChange: (value: string) => void;
}) {
  const toast = useKeel((s) => s.toast);
  const [pasting, setPasting] = useState(false);

  const diff = useMemo(() => {
    if (!baseline) return null;
    return diffLines(baseline, result.bodyText ?? "");
  }, [baseline, result.bodyText]);

  const current = result.bodyText ?? "";

  const useClipboardAsBaseline = async () => {
    setPasting(true);
    try {
      const text = await readText();
      if (!text.trim()) {
        toast("Clipboard is empty", "error");
        return;
      }
      onBaselineChange(text);
      toast("Baseline loaded from clipboard", "success");
    } catch (e) {
      toast(String(e), "error");
    } finally {
      setPasting(false);
    }
  };

  const copyCurrent = async () => {
    try {
      await writeText(current);
      toast("Response copied", "success");
    } catch (e) {
      toast(String(e), "error");
    }
  };

  if (!baseline) {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-3">
        <div className="text-xs text-fg-2 leading-relaxed">
          Compare this response against a previous one. Paste the earlier response body (or copy it
          to the clipboard and load it) — the diff updates live.
        </div>
        <div className="flex gap-2">
          <Button
            variant="primary"
            onClick={() => void useClipboardAsBaseline()}
            disabled={pasting}
          >
            <ClipboardPaste size={13} />
            {pasting ? "Reading…" : "Load from clipboard"}
          </Button>
          <Button variant="ghost" onClick={() => void copyCurrent()}>
            <Copy size={13} />
            Copy current
          </Button>
        </div>
        <textarea
          aria-label="Previous response body"
          placeholder="Paste the previous response body here…"
          value={baseline}
          onChange={(e) => onBaselineChange(e.target.value)}
          spellCheck={false}
          className="min-h-[220px] w-full flex-1 rounded border border-line-0 bg-bg-2 p-2 font-mono text-xs text-fg-0 outline-none resize-y"
        />
      </div>
    );
  }

  if (!diff) {
    return (
      <div className="flex-1 min-h-0 p-3 text-xs text-fg-2">No previous response loaded.</div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex items-center gap-2 border-b border-line-0 px-2.5 py-1 shrink-0">
        <span className="text-[11px] text-fg-2">
          {diff.changed ? (
            <>
              <span className="text-danger">{diff.removed}</span> removed ·{" "}
              <span className="text-ok">{diff.added}</span> added
            </>
          ) : (
            "No changes"
          )}
        </span>
        <div className="flex-1" />
        <IconButton title="Clear baseline" onClick={() => onBaselineChange("")}>
          <X size={12} />
        </IconButton>
      </div>
      <div className="flex-1 min-h-0 overflow-auto font-mono text-[11px]">
        {diff.lines.map((line, i) => {
          const bg =
            line.kind === "removed"
              ? "bg-danger/10"
              : line.kind === "added"
                ? "bg-ok/10"
                : undefined;
          const sign = line.kind === "removed" ? "-" : line.kind === "added" ? "+" : " ";
          return (
            <div key={i} className={cn("flex gap-2 whitespace-pre", bg)}>
              <span className="w-8 shrink-0 text-right text-fg-2 select-none">
                {line.oldNo ?? ""}
              </span>
              <span className="w-8 shrink-0 text-right text-fg-2 select-none">
                {line.newNo ?? ""}
              </span>
              <span
                className={cn(
                  "w-3 shrink-0 select-none",
                  line.kind === "removed" && "text-danger",
                  line.kind === "added" && "text-ok",
                )}
              >
                {sign}
              </span>
              <span className="text-fg-0">{line.text}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
