import { useEffect, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { Button, Modal, TextInput } from "@/components/ui";
import { useKeel } from "@/state/store";

export function repoName(url: string): string {
  const trimmed = url.trim().replace(/[/\\]+$/, "");
  const withoutGit = trimmed.replace(/\.git$/, "");
  const parts = withoutGit.split(/[/\\:]/).filter(Boolean);
  return parts[parts.length - 1] ?? "";
}

export function joinDestination(parent: string, name: string): string | null {
  const folder = name.trim();
  if (!parent || !folder) return null;
  const separator = parent.includes("\\") && !parent.includes("/") ? "\\" : "/";
  return `${parent.replace(/[/\\]+$/, "")}${separator}${folder}`;
}

export function cloneDestination(parent: string, url: string): string | null {
  return joinDestination(parent, repoName(url));
}

export function CloneWorkspaceModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const cloneWorkspace = useKeel((s) => s.cloneWorkspace);

  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [parent, setParent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setUrl("");
    setName("");
    setNameTouched(false);
    setParent(null);
    setBusy(false);
    setError(null);
  }, [open]);

  const dest = joinDestination(parent ?? "", name);

  const chooseParent = async () => {
    const picked = await openDialog({ directory: true });
    if (picked) setParent(picked);
  };

  const clone = async () => {
    if (!dest || busy) return;
    setBusy(true);
    setError(null);
    try {
      await cloneWorkspace(url.trim(), dest);
      onClose();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Clone project" width="max-w-md">
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void clone();
        }}
      >
        <label className="flex flex-col gap-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-fg-2">
            Repository URL
          </span>
          <TextInput
            autoFocus
            aria-label="Repository URL"
            placeholder="https://github.com/org/api.git"
            value={url}
            onChange={(e) => {
              const next = e.target.value;
              setUrl(next);
              if (!nameTouched) setName(repoName(next));
            }}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-fg-2">
            Folder name
          </span>
          <TextInput
            aria-label="Folder name"
            placeholder="api"
            value={name}
            onChange={(e) => {
              setNameTouched(true);
              setName(e.target.value.replace(/[/\\]/g, ""));
            }}
          />
        </label>
        <div className="flex flex-col gap-1">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-fg-2">
            Parent folder
          </span>
          <Button type="button" onClick={() => void chooseParent()}>
            Choose folder…
          </Button>
          {dest && (
            <span className="font-mono text-[10px] break-all text-fg-2">
              Cloning into {dest}
            </span>
          )}
        </div>
        {error && <p className="text-[11px] text-danger break-words">{error}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={!dest || busy}>
            {busy ? "Cloning…" : "Clone"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default CloneWorkspaceModal;
