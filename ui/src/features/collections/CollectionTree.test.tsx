import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import type { invoke } from "@tauri-apps/api/core";
import { readText } from "@tauri-apps/plugin-clipboard-manager";
import { CollectionTree } from "./CollectionTree";
import { installDefaultResponses, invokeMock, resetStore } from "@/test/helpers";
import { useKeel } from "@/state/store";

vi.mock("@tauri-apps/plugin-clipboard-manager", () => ({
  readText: vi.fn(() => Promise.resolve("")),
  writeText: vi.fn(() => Promise.resolve()),
}));

const tree = [
  {
    path: "get-flow-id.yaml",
    name: "Get Flow ID",
    kind: "request" as const,
    method: "GET" as const,
  },
];

const treeWithFolder = [
  {
    path: "users",
    name: "users",
    kind: "folder" as const,
    children: [],
  },
  ...tree,
];

function dragOnto(source: Element, target: Element, clientY: number) {
  vi.spyOn(target, "getBoundingClientRect").mockReturnValue({
    top: 0, height: 28, bottom: 28, left: 0, right: 100, width: 100, x: 0, y: 0, toJSON() {},
  });
  document.elementFromPoint = () => target as HTMLElement;
  fireEvent.mouseDown(source, { clientX: 10, clientY: 0, button: 0 });
  fireEvent.mouseMove(document, { clientX: 14, clientY });
  fireEvent.mouseUp(document, { clientX: 14, clientY });
}

describe("CollectionTree drag and drop", () => {
  beforeEach(() => {
    installDefaultResponses();
    resetStore();
    useKeel.setState({ tree: treeWithFolder });
  });

  it("drops a request onto a folder", async () => {
    render(<CollectionTree />);
    const request = screen.getByText("Get Flow ID").closest("[role=treeitem]")!;
    const folder = screen.getByText("users").closest("[role=treeitem]")!;
    dragOnto(request, folder, 14);

    await waitFor(() =>
      expect(
        invokeMock.mock.calls.some(
          (c) =>
            c[0] === "node_move" &&
            (c[1] as { path: string; dest: string }).path === "get-flow-id.yaml" &&
            (c[1] as { path: string; dest: string }).dest === "users",
        ),
      ).toBe(true),
    );
  });

  it("drops above a sibling to reorder", async () => {
    const second = { path: "list.yaml", name: "List", kind: "request" as const, method: "GET" as const };
    useKeel.setState({ tree: [...treeWithFolder, second] });
    render(<CollectionTree />);
    const source = screen.getByText("List").closest("[role=treeitem]")!;
    const target = screen.getByText("Get Flow ID").closest("[role=treeitem]")!;
    dragOnto(source, target, 2);

    await waitFor(() =>
      expect(
        invokeMock.mock.calls.some(
          (c) =>
            c[0] === "node_reorder" &&
            (c[1] as { path: string; target: string; before: boolean }).path === "list.yaml" &&
            (c[1] as { path: string; target: string; before: boolean }).target === "get-flow-id.yaml" &&
            (c[1] as { path: string; target: string; before: boolean }).before === true,
        ),
      ).toBe(true),
    );
  });
});

describe("CollectionTree rename", () => {
  beforeEach(() => {
    installDefaultResponses();
    resetStore();
    useKeel.setState({ tree });
  });

  it("right-click → Rename shows an inline input that stays open", async () => {
    render(<CollectionTree />);
    fireEvent.contextMenu(screen.getByText("Get Flow ID"));
    fireEvent.mouseDown(screen.getByText("Rename"));

    const input = await screen.findByDisplayValue("Get Flow ID");
    // the input must remain mounted (regression: blur dismissed it instantly)
    expect(input).toBeTruthy();
  });

  it("commits the inline rename on Enter", async () => {
    render(<CollectionTree />);
    fireEvent.contextMenu(screen.getByText("Get Flow ID"));
    fireEvent.mouseDown(screen.getByText("Rename"));

    const input = await screen.findByDisplayValue("Get Flow ID");
    fireEvent.change(input, { target: { value: "Get Flow ID v2" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() =>
      expect(
        invokeMock.mock.calls.some(
          (c) =>
            c[0] === "request_rename" &&
            (c[1] as { path: string; newName: string }).path === "get-flow-id.yaml" &&
            (c[1] as { path: string; newName: string }).newName === "Get Flow ID v2",
        ),
      ).toBe(true),
    );
  });

  it("Escape cancels the inline rename", async () => {
    render(<CollectionTree />);
    fireEvent.contextMenu(screen.getByText("Get Flow ID"));
    fireEvent.mouseDown(screen.getByText("Rename"));

    const input = await screen.findByDisplayValue("Get Flow ID");
    fireEvent.keyDown(input, { key: "Escape" });

    expect(screen.queryByDisplayValue("Get Flow ID")).toBeNull();
    expect(invokeMock.mock.calls.some((c) => c[0] === "request_rename")).toBe(false);
  });
});

describe("CollectionTree search", () => {
  beforeEach(() => {
    installDefaultResponses();
    resetStore();
    useKeel.setState({
      tree: [
        {
          path: "users",
          name: "users",
          kind: "folder",
          children: [
            {
              path: "users/list.yaml",
              name: "List users",
              kind: "request",
              method: "GET",
              url: "{{baseUrl}}/users",
            },
          ],
        },
        {
          path: "auth/login.yaml",
          name: "Login",
          kind: "request",
          method: "POST",
          url: "{{baseUrl}}/auth/login",
        },
      ],
    });
  });

  it("filters by name and keeps the parent folder", () => {
    render(<CollectionTree />);
    fireEvent.change(screen.getByLabelText("Search requests"), { target: { value: "login" } });
    expect(screen.queryByText("List users")).toBeNull();
    expect(screen.getByText("Login")).toBeTruthy();
    expect(screen.queryByText("users")).toBeNull();
  });

  it("filters by protocol name", () => {
    useKeel.setState({
      tree: [
        {
          path: "graphql/introspect.yaml",
          name: "Introspect",
          kind: "request",
          method: "POST",
          protocol: "graphql",
        },
        {
          path: "rest/list.yaml",
          name: "List users",
          kind: "request",
          method: "GET",
        },
      ],
    });
    render(<CollectionTree />);
    fireEvent.change(screen.getByLabelText("Search requests"), { target: { value: "graphql" } });
    expect(screen.getByText("Introspect")).toBeTruthy();
    expect(screen.queryByText("List users")).toBeNull();
  });

  it("matches a URL and shows no matches when nothing hits", () => {
    render(<CollectionTree />);
    fireEvent.change(screen.getByLabelText("Search requests"), { target: { value: "/users" } });
    expect(screen.getByText("List users")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Search requests"), { target: { value: "nope" } });
    expect(screen.getByText(/No matches/)).toBeTruthy();
  });
});

describe("CollectionTree run", () => {
  beforeEach(() => {
    installDefaultResponses();
    resetStore();
    useKeel.setState({ tree });
  });

  it("runs a single request from the row button", async () => {
    render(<CollectionTree />);
    fireEvent.click(screen.getByLabelText("Run Get Flow ID"));

    await waitFor(() =>
      expect(invokeMock.mock.calls.some((c) => c[0] === "request_read")).toBe(true),
    );
    await waitFor(() =>
      expect(
        invokeMock.mock.calls.some(
          (c) => c[0] === "send_request" && (c[1] as { path: string }).path === "get-flow-id.yaml",
        ),
      ).toBe(true),
    );
  });

  it("offers Run on right click", async () => {
    render(<CollectionTree />);
    fireEvent.contextMenu(screen.getByText("Get Flow ID"));

    expect(screen.getByText("Run")).toBeTruthy();
    expect(screen.getByText("Open")).toBeTruthy();
  });
});

describe("CollectionTree export", () => {  beforeEach(() => {
    installDefaultResponses();
    resetStore();
    useKeel.setState({ tree });
    vi.mocked(saveDialog).mockReset();
  });

  it("lets the user pick OpenAPI instead of zip", async () => {
    vi.mocked(saveDialog).mockResolvedValue("/tmp/collection.json");
    invokeMock.mockImplementation(((cmd: string) => {
      if (cmd === "export_openapi") return Promise.resolve('{"openapi":"3.0.3"}');
      if (cmd === "export_collection") return Promise.resolve("UEs=");
      return Promise.resolve(null);
    }) as typeof invokeMock);
    render(<CollectionTree />);
    fireEvent.click(screen.getByTitle("More"));
    fireEvent.click(screen.getByText("Export collection"));
    fireEvent.change(screen.getByLabelText("Export format"), { target: { value: "json" } });
    fireEvent.click(screen.getByRole("button", { name: "Export" }));

    await waitFor(() =>
      expect(invokeMock.mock.calls.some((c) => c[0] === "export_openapi")).toBe(true),
    );
    expect(invokeMock.mock.calls.some((c) => c[0] === "export_collection")).toBe(false);
    const saved = invokeMock.mock.calls.find((c) => c[0] === "save_response");
    expect((saved?.[1] as { path: string }).path).toBe("/tmp/collection.json");
    expect(vi.mocked(saveDialog).mock.calls[0]?.[0]).toMatchObject({
      defaultPath: "collection.json",
      filters: [{ name: "OpenAPI (JSON)", extensions: ["json"] }],
    });
  });
});

describe("CollectionTree clipboard cURL import", () => {
  beforeEach(() => {
    installDefaultResponses();
    resetStore();
    useKeel.setState({ tree });
    vi.mocked(readText).mockReset();
  });

  it("imports the clipboard curl command into the current folder", async () => {
    vi.mocked(readText).mockResolvedValue(
      'curl -X POST "https://api.example.com/users" -H "Content-Type: application/json" -d \'{"name":"a"}\'',
    );
    invokeMock.mockImplementation(((cmd: string) =>
      Promise.resolve(cmd === "import_curl" ? "users/new-user.yaml" : null)) as unknown as typeof invoke);
    render(<CollectionTree />);

    fireEvent.click(screen.getByLabelText("Add"));
    fireEvent.click(screen.getByText("Paste cURL from clipboard"));

    await waitFor(() =>
      expect(
        invokeMock.mock.calls.some(
          (c) =>
            c[0] === "import_curl" &&
            (c[1] as { text: string }).text.startsWith("curl -X POST"),
        ),
      ).toBe(true),
    );
    expect(useKeel.getState().toasts.some((t) => t.message.includes("Imported users/new-user.yaml"))).toBe(
      true,
    );
  });

  it("toasts an error when the clipboard is not a curl command", async () => {
    vi.mocked(readText).mockResolvedValue("not a curl command");
    render(<CollectionTree />);

    fireEvent.click(screen.getByLabelText("Add"));
    fireEvent.click(screen.getByText("Paste cURL from clipboard"));

    await waitFor(() =>
      expect(useKeel.getState().toasts.some((t) => t.kind === "error")).toBe(true),
    );
    expect(invokeMock.mock.calls.some((c) => c[0] === "import_curl")).toBe(false);
  });
});

describe("CollectionTree method badges", () => {
  it("renders protocol badges for graphql, grpc, ws, and http methods", () => {
    installDefaultResponses();
    resetStore();
    useKeel.setState({
      tree: [
        {
          path: "graphql/introspect.yaml",
          name: "Introspect",
          kind: "request",
          method: "POST",
          protocol: "graphql",
        },
        {
          path: "grpc/user.yaml",
          name: "GetUser",
          kind: "request",
          method: "GET",
          protocol: "grpc",
        },
        {
          path: "ws/chat.yaml",
          name: "ChatSocket",
          kind: "request",
          method: "GET",
          protocol: "websocket",
        },
        {
          path: "rest/create.yaml",
          name: "CreateUser",
          kind: "request",
          method: "POST",
          protocol: "http",
        },
        {
          path: "rest/get.yaml",
          name: "GetUserRest",
          kind: "request",
          method: "GET",
        },
      ],
    });
    render(<CollectionTree />);
    expect(screen.getByText("GQL")).toBeTruthy();
    expect(screen.getByText("GRPC")).toBeTruthy();
    expect(screen.getByText("WS")).toBeTruthy();
    expect(screen.getByText("POST")).toBeTruthy();
    expect(screen.getByText("GET")).toBeTruthy();
  });
});
