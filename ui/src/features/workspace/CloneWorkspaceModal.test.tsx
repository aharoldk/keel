import { beforeEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  cloneDestination,
  CloneWorkspaceModal,
  joinDestination,
  repoName,
} from "./CloneWorkspaceModal";
import {
  defaultResponses,
  installDefaultResponses,
  invokeMock,
  openDialogMock,
  resetStore,
} from "@/test/helpers";
import { useKeel } from "@/state/store";

describe("cloneDestination", () => {
  it("derives the folder from HTTPS, SSH and git@ URLs", () => {
    expect(repoName("https://github.com/org/repo.git")).toBe("repo");
    expect(repoName("git@github.com:org/repo.git")).toBe("repo");
    expect(cloneDestination("/tmp", "https://github.com/org/repo.git")).toBe(
      "/tmp/repo",
    );
    expect(cloneDestination("/tmp/", "git@github.com:org/repo.git")).toBe(
      "/tmp/repo",
    );
    expect(joinDestination("/tmp/", "api")).toBe("/tmp/api");
  });
});

describe("CloneWorkspaceModal", () => {
  beforeEach(() => {
    installDefaultResponses();
    resetStore();
  });

  it("clones into the parent folder and opens the workspace", async () => {
    openDialogMock.mockResolvedValue("/tmp/projects");
    invokeMock.mockImplementation(((cmd: string, args?: { dest?: string }) => {
      if (cmd === "workspace_clone") {
        return Promise.resolve({
          root: args?.dest,
          name: "Repo",
          hasGit: true,
        });
      }
      return Promise.resolve(structuredClone(defaultResponses[cmd] ?? null));
    }) as unknown as typeof invoke);

    const onClose = vi.fn();
    render(<CloneWorkspaceModal open onClose={onClose} />);

    fireEvent.change(screen.getByLabelText("Repository URL"), {
      target: { value: "https://github.com/org/repo.git" },
    });
    fireEvent.click(screen.getByText("Choose folder…"));
    await screen.findByText("Cloning into /tmp/projects/repo");

    fireEvent.click(screen.getByRole("button", { name: "Clone" }));

    await waitFor(() => {
      expect(invokeMock).toHaveBeenCalledWith("workspace_clone", {
        url: "https://github.com/org/repo.git",
        dest: "/tmp/projects/repo",
      });
    });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(useKeel.getState().workspace?.root).toBe("/tmp/projects/repo");
  });

  it("lets the folder name override the derived one", async () => {
    openDialogMock.mockResolvedValue("/tmp/projects");
    invokeMock.mockImplementation(((cmd: string) =>
      Promise.resolve(structuredClone(defaultResponses[cmd] ?? null))) as unknown as typeof invoke);

    render(<CloneWorkspaceModal open onClose={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("Repository URL"), {
      target: { value: "https://github.com/org/repo.git" },
    });
    fireEvent.change(screen.getByLabelText("Folder name"), {
      target: { value: "my api" },
    });
    fireEvent.click(screen.getByText("Choose folder…"));

    expect(await screen.findByText("Cloning into /tmp/projects/my api")).toBeTruthy();
  });

  it("keeps the dialog open and shows the error when cloning fails", async () => {
    openDialogMock.mockResolvedValue("/tmp/projects");
    invokeMock.mockImplementation(((cmd: string) => {
      if (cmd === "workspace_clone") {
        return Promise.reject("`/tmp/projects/repo` already exists and is not empty");
      }
      return Promise.resolve(structuredClone(defaultResponses[cmd] ?? null));
    }) as unknown as typeof invoke);

    const onClose = vi.fn();
    render(<CloneWorkspaceModal open onClose={onClose} />);

    fireEvent.change(screen.getByLabelText("Repository URL"), {
      target: { value: "https://github.com/org/repo.git" },
    });
    fireEvent.click(screen.getByText("Choose folder…"));
    await screen.findByText("Cloning into /tmp/projects/repo");
    fireEvent.click(screen.getByRole("button", { name: "Clone" }));

    expect(
      await screen.findByText(/already exists and is not empty/),
    ).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });
});
