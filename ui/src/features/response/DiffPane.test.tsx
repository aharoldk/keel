import { beforeEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readText, writeText } from "@tauri-apps/plugin-clipboard-manager";
import DiffPane from "./DiffPane";
import { resetStore } from "@/test/helpers";

vi.mock("@tauri-apps/plugin-clipboard-manager", () => ({
  readText: vi.fn(() => Promise.resolve("")),
  writeText: vi.fn(() => Promise.resolve()),
}));

const result = {
  bodyText: "a\nb\nc",
  contentType: "application/json",
  headers: [],
  cookies: [],
  testResults: [],
  timeline: [],
  status: 200,
  statusText: "OK",
  timeMs: 5,
  sizeBytes: 5,
  missingVariables: [],
  secretsUsed: [],
} as never;

function Host() {
  const [baseline, setBaseline] = useState("");
  return <DiffPane result={result} baseline={baseline} onBaselineChange={setBaseline} />;
}

describe("DiffPane", () => {
  beforeEach(() => {
    resetStore();
    vi.mocked(readText).mockReset();
    vi.mocked(writeText).mockReset();
  });

  it("shows a paste prompt when no baseline is loaded", () => {
    render(<Host />);
    expect(screen.getByText(/Compare this response against a previous one/)).toBeTruthy();
    expect(screen.getByPlaceholderText("Paste the previous response body here…")).toBeTruthy();
  });

  it("renders additions and removals against a pasted baseline", async () => {
    render(<Host />);
    const ta = screen.getByPlaceholderText("Paste the previous response body here…");
    fireEvent.change(ta, { target: { value: "a\nX\nc" } });
    expect(await screen.findByText("X")).toBeTruthy();
    expect(screen.getByText(/removed/)).toBeTruthy();
  });

  it("loads the baseline from the clipboard", async () => {
    vi.mocked(readText).mockResolvedValue("a\nb\nc\nnew");
    render(<Host />);
    fireEvent.click(screen.getByText("Load from clipboard"));
    await waitFor(() => expect(readText).toHaveBeenCalled());
    expect(await screen.findByText(/removed/)).toBeTruthy();
    expect(screen.getByText("new")).toBeTruthy();
  });

  it("clears the baseline back to the prompt", async () => {
    render(<Host />);
    fireEvent.change(screen.getByPlaceholderText("Paste the previous response body here…"), {
      target: { value: "a\nX\nc" },
    });
    await screen.findByText("X");
    fireEvent.click(screen.getByTitle("Clear baseline"));
    expect(screen.getByPlaceholderText("Paste the previous response body here…")).toBeTruthy();
  });
});
